package server

import (
	"context"
	"errors"
	"log"
	"strings"

	"github.com/jackc/pgx/v5"

	"server/internal/alerting"
	db "server/internal/db/sqlc"
)

// Every member has their own alert rules for an orchard. Who may call what is
// decided before any handler in this file runs (policies in authz.go): the
// caller is a member of the orchard, or the rule is theirs. The handlers
// only ever read and write the caller's own rules.

// Alerts is the part of the alerting service the HTTP handlers need.
type Alerts interface {
	// SendTest delivers a test notification to the user right away.
	SendTest(ctx context.Context, userID, channel string) error
}

const (
	maxAlertEvents    = 50
	maxOfflineMinutes = 7 * 24 * 60
)

var validMetrics = map[db.MetricType]bool{
	db.MetricTypeTemperature:  true,
	db.MetricTypeSoilMoisture: true,
	db.MetricTypeHumidity:     true,
	db.MetricTypePh:           true,
	db.MetricTypeBatteryLevel: true,
}

func ruleToAPI(rule db.AlertRule) AlertRule {
	out := AlertRule{
		Id:        rule.ID,
		OrchardId: rule.OrchardID,
		Name:      rule.Name,
		Kind:      AlertRuleKind(rule.Kind),
		Threshold: rule.Threshold,
		Channels:  make([]NotificationChannel, len(rule.Channels)),
		Enabled:   rule.Enabled,
	}
	for i, channel := range rule.Channels {
		out.Channels[i] = NotificationChannel(channel)
	}
	if rule.MetricType.Valid {
		metric := MetricType(rule.MetricType.MetricType)
		out.MetricType = &metric
	}
	if rule.Comparison != nil {
		comparison := AlertComparison(*rule.Comparison)
		out.Comparison = &comparison
	}
	if rule.OfflineMinutes != nil {
		minutes := int(*rule.OfflineMinutes)
		out.OfflineMinutes = &minutes
	}
	return out
}

// ruleFields is a validated AlertRuleInput in database terms.
type ruleFields struct {
	name           string
	kind           string
	metric         db.NullMetricType
	comparison     *string
	threshold      *float64
	offlineMinutes *int32
	channels       []string
	enabled        bool
}

// validateRule returns the rule to store, or a message saying what is wrong
// with the input.
func validateRule(in AlertRuleInput) (ruleFields, string) {
	out := ruleFields{
		name:     strings.TrimSpace(in.Name),
		kind:     string(in.Kind),
		channels: []string{},
		enabled:  in.Enabled,
	}
	if len(out.name) < 2 || len(out.name) > 64 {
		return out, "name must be between 2 and 64 characters"
	}

	for _, channel := range in.Channels {
		if channel != Email {
			return out, "unknown notification channel"
		}
		if len(out.channels) == 0 {
			out.channels = append(out.channels, alerting.ChannelEmail)
		}
	}

	switch out.kind {
	case alerting.KindThreshold:
		if in.MetricType == nil || in.Comparison == nil || in.Threshold == nil {
			return out, "threshold rules need metric_type, comparison and threshold"
		}
		if in.OfflineMinutes != nil {
			return out, "threshold rules have no offline_minutes"
		}
		metric := db.MetricType(*in.MetricType)
		if !validMetrics[metric] {
			return out, "unknown metric_type"
		}
		comparison := string(*in.Comparison)
		if comparison != alerting.ComparisonBelow && comparison != alerting.ComparisonAbove {
			return out, "comparison must be below or above"
		}
		threshold := *in.Threshold
		out.metric = db.NullMetricType{MetricType: metric, Valid: true}
		out.comparison = &comparison
		out.threshold = &threshold
	case alerting.KindOffline:
		if in.MetricType != nil || in.Comparison != nil || in.Threshold != nil {
			return out, "offline rules only take offline_minutes"
		}
		if in.OfflineMinutes == nil || *in.OfflineMinutes < alerting.MinOfflineMinutes || *in.OfflineMinutes > maxOfflineMinutes {
			return out, "offline_minutes must be between 30 and 10080"
		}
		minutes := int32(*in.OfflineMinutes)
		out.offlineMinutes = &minutes
	default:
		return out, "kind must be threshold or offline"
	}
	return out, ""
}

func (s Server) GetAlertRules(ctx context.Context, request GetAlertRulesRequestObject) (GetAlertRulesResponseObject, error) {
	userID, ok := userIDFromContext(ctx)
	if !ok {
		return GetAlertRules401JSONResponse(errorResponse(401, Unauthorized, "unauthorized")), nil
	}

	rules, err := s.queries.ListAlertRulesForUser(ctx, db.ListAlertRulesForUserParams{
		OrchardID: request.OrchardId,
		UserID:    userID,
	})
	if err != nil {
		log.Printf("error listing alert rules of user %s for orchard %s: %v", userID, request.OrchardId, err)
		return nil, err
	}

	out := make([]AlertRule, len(rules))
	for i, rule := range rules {
		out[i] = ruleToAPI(rule)
	}
	return GetAlertRules200JSONResponse(out), nil
}

func (s Server) CreateAlertRule(ctx context.Context, request CreateAlertRuleRequestObject) (CreateAlertRuleResponseObject, error) {
	userID, ok := userIDFromContext(ctx)
	if !ok {
		return CreateAlertRule401JSONResponse(errorResponse(401, Unauthorized, "unauthorized")), nil
	}

	fields, problem := validateRule(*request.Body)
	if problem != "" {
		return CreateAlertRule400JSONResponse(errorResponse(400, InvalidRequest, problem)), nil
	}

	rule, err := s.queries.CreateAlertRule(ctx, db.CreateAlertRuleParams{
		OrchardID:      request.OrchardId,
		UserID:         userID,
		Name:           fields.name,
		Kind:           fields.kind,
		MetricType:     fields.metric,
		Comparison:     fields.comparison,
		Threshold:      fields.threshold,
		OfflineMinutes: fields.offlineMinutes,
		Channels:       fields.channels,
		Enabled:        fields.enabled,
	})
	if err != nil {
		log.Printf("error creating alert rule of user %s in orchard %s: %v", userID, request.OrchardId, err)
		return nil, err
	}
	return CreateAlertRule201JSONResponse(ruleToAPI(rule)), nil
}

func (s Server) UpdateAlertRule(ctx context.Context, request UpdateAlertRuleRequestObject) (UpdateAlertRuleResponseObject, error) {
	existing, err := s.queries.GetAlertRule(ctx, request.RuleId)
	if errors.Is(err, pgx.ErrNoRows) {
		return UpdateAlertRule404JSONResponse(errorResponse(404, NotFound, "alert rule not found")), nil
	}
	if err != nil {
		return nil, err
	}

	fields, problem := validateRule(*request.Body)
	if problem != "" {
		return UpdateAlertRule400JSONResponse(errorResponse(400, InvalidRequest, problem)), nil
	}
	if fields.kind != existing.Kind {
		return UpdateAlertRule400JSONResponse(errorResponse(400, AlertKindImmutable, "the kind of a rule cannot be changed")), nil
	}

	rule, err := s.queries.UpdateAlertRule(ctx, db.UpdateAlertRuleParams{
		ID:             existing.ID,
		Name:           fields.name,
		MetricType:     fields.metric,
		Comparison:     fields.comparison,
		Threshold:      fields.threshold,
		OfflineMinutes: fields.offlineMinutes,
		Channels:       fields.channels,
		Enabled:        fields.enabled,
	})
	if err != nil {
		log.Printf("error updating alert rule %s: %v", existing.ID, err)
		return nil, err
	}

	// A rule that is switched off is no longer checked, so nothing would
	// ever resolve its open incidents. End them here, without a message.
	if !rule.Enabled {
		if err := s.queries.ResolveAlertEventsForRule(ctx, rule.ID); err != nil {
			log.Printf("error closing incidents of rule %s: %v", rule.ID, err)
		}
	}
	return UpdateAlertRule200JSONResponse(ruleToAPI(rule)), nil
}

func (s Server) DeleteAlertRule(ctx context.Context, request DeleteAlertRuleRequestObject) (DeleteAlertRuleResponseObject, error) {
	if err := s.queries.DeleteAlertRule(ctx, request.RuleId); err != nil {
		log.Printf("error deleting alert rule %s: %v", request.RuleId, err)
		return nil, err
	}
	return DeleteAlertRule204Response{}, nil
}

func (s Server) GetAlertEvents(ctx context.Context, request GetAlertEventsRequestObject) (GetAlertEventsResponseObject, error) {
	userID, ok := userIDFromContext(ctx)
	if !ok {
		return GetAlertEvents401JSONResponse(errorResponse(401, Unauthorized, "unauthorized")), nil
	}

	rows, err := s.queries.ListAlertEventsForUser(ctx, db.ListAlertEventsForUserParams{
		OrchardID: request.OrchardId,
		UserID:    userID,
		MaxRows:   maxAlertEvents,
	})
	if err != nil {
		log.Printf("error listing alert events of user %s for orchard %s: %v", userID, request.OrchardId, err)
		return nil, err
	}

	events := make([]AlertEvent, len(rows))
	for i, row := range rows {
		event := AlertEvent{
			Id:           row.ID,
			RuleId:       row.RuleID,
			RuleName:     row.RuleName,
			StationId:    row.StationID,
			StationName:  row.StationName,
			Kind:         AlertRuleKind(row.Kind),
			Threshold:    row.Threshold,
			TriggerValue: row.TriggerValue,
			FiredAt:      row.FiredAt.Time,
		}
		if row.ResolvedAt.Valid {
			resolvedAt := row.ResolvedAt.Time
			event.ResolvedAt = &resolvedAt
		}
		if row.MetricType.Valid {
			metric := MetricType(row.MetricType.MetricType)
			event.MetricType = &metric
		}
		if row.Comparison != nil {
			comparison := AlertComparison(*row.Comparison)
			event.Comparison = &comparison
		}
		events[i] = event
	}
	return GetAlertEvents200JSONResponse(events), nil
}

func (s Server) SendTestNotification(ctx context.Context, request SendTestNotificationRequestObject) (SendTestNotificationResponseObject, error) {
	userID, ok := userIDFromContext(ctx)
	if !ok {
		return SendTestNotification401JSONResponse(errorResponse(401, Unauthorized, "unauthorized")), nil
	}
	channel := string(request.Body.Channel)
	err := s.alerts.SendTest(ctx, userID, channel)
	switch {
	case errors.Is(err, alerting.ErrChannelUnavailable):
		return SendTestNotification400JSONResponse(errorResponse(400, ChannelUnavailable, "this channel is not set up on the server yet")), nil
	case err != nil:
		// The detail (SMTP host, provider reply) stays in the server log.
		log.Printf("error sending test notification to user %s over %s: %v", userID, channel, err)
		return SendTestNotification502JSONResponse(errorResponse(502, TestNotificationFailed, "the test notification could not be delivered")), nil
	}
	return SendTestNotification204Response{}, nil
}
