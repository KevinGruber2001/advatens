package alerting

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	db "server/internal/db/sqlc"
)

// staleAfter: readings older than this update last_seen_at but are not
// checked against rules. The MQTT session replays queued uplinks after
// server downtime, and nobody wants a frost alert for a reading from hours
// ago.
const staleAfter = 30 * time.Minute

// Evaluate checks one uplink against every member's threshold rules for the
// station's orchard. It logs its own errors: a failure here must never stop
// measurement ingest.
func (s *Service) Evaluate(ctx context.Context, station db.Station, readings []Reading) {
	if len(readings) == 0 {
		return
	}
	latest := readings[0].Time
	byMetric := make(map[db.MetricType]Reading, len(readings))
	for _, r := range readings {
		byMetric[r.Metric] = r
		if r.Time.After(latest) {
			latest = r.Time
		}
	}

	if err := s.queries.TouchStationLastSeen(ctx, db.TouchStationLastSeenParams{
		ID:     station.ID,
		SeenAt: pgtype.Timestamptz{Time: latest, Valid: true},
	}); err != nil {
		slog.Error("alerting: updating last_seen_at failed", "station_id", station.ID, "error", err)
	}

	if time.Since(latest) > staleAfter {
		return
	}

	rules, err := s.queries.ListEnabledThresholdRules(ctx, station.OrchardID)
	if err != nil {
		slog.Error("alerting: loading rules failed", "station_id", station.ID, "error", err)
		return
	}
	if len(rules) == 0 {
		return
	}
	open, err := s.queries.ListOpenAlertEventsForStation(ctx, station.ID)
	if err != nil {
		slog.Error("alerting: loading open incidents failed", "station_id", station.ID, "error", err)
		return
	}
	openByRule := make(map[uuid.UUID]db.AlertEvent, len(open))
	for _, event := range open {
		openByRule[event.RuleID] = event
	}

	for _, rule := range rules {
		reading, ok := byMetric[rule.MetricType.MetricType]
		if !ok {
			continue
		}
		// The table's check constraint guarantees these on threshold rules.
		comparison, threshold := *rule.Comparison, *rule.Threshold
		event, isOpen := openByRule[rule.ID]

		var changed db.AlertEvent
		switch {
		case !isOpen && breached(comparison, threshold, reading.Value):
			changed, err = s.queries.OpenAlertEvent(ctx, db.OpenAlertEventParams{
				RuleID:       rule.ID,
				StationID:    station.ID,
				FiredAt:      pgtype.Timestamptz{Time: reading.Time, Valid: true},
				TriggerValue: &reading.Value,
				Threshold:    &threshold,
			})
		case isOpen && recovered(rule.MetricType.MetricType, comparison, threshold, reading.Value):
			changed, err = s.queries.ResolveAlertEvent(ctx, db.ResolveAlertEventParams{
				ID:         event.ID,
				ResolvedAt: pgtype.Timestamptz{Time: reading.Time, Valid: true},
			})
		default:
			continue
		}
		// ErrNoRows: another uplink of the same station got there first.
		if errors.Is(err, pgx.ErrNoRows) {
			continue
		}
		if err != nil {
			slog.Error("alerting: recording incident failed", "rule_id", rule.ID, "station_id", station.ID, "error", err)
			continue
		}
		s.notify(ctx, changed.ID, &reading)
	}
}

// checkOffline opens an incident for every station that has been silent for
// longer than an offline rule allows, and resolves the incidents of stations
// that are reporting again.
func (s *Service) checkOffline(ctx context.Context, now time.Time) {
	at := pgtype.Timestamptz{Time: now, Valid: true}

	opened, err := s.queries.OpenOfflineAlertEvents(ctx, at)
	if err != nil {
		slog.Error("alerting: opening offline incidents failed", "error", err)
	}
	resolved, err := s.queries.ResolveOfflineAlertEvents(ctx, at)
	if err != nil {
		slog.Error("alerting: resolving offline incidents failed", "error", err)
	}
	for _, event := range append(opened, resolved...) {
		s.notify(ctx, event.ID, nil)
	}
}
