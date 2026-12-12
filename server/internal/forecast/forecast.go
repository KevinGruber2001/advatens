// Package forecast keeps a public weather forecast for every orchard that
// lies somewhere: one whose plot is known or that has a placed station.
//
// Forecasts are stored as they were issued and never overwritten: the newest
// is what the app shows, and all of them, next to what the orchard's stations
// then measured, are what a correction per station can later be learned from.
package forecast

import (
	"context"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	db "server/internal/db/sqlc"
)

const (
	// The models covering the Alps are re-run every 3 hours at most.
	refreshAfter = 3 * time.Hour
	// How soon a newly located orchard, or one whose fetch failed, is picked up.
	checkInterval = 15 * time.Minute
)

// Hour is the forecast for one hour. A value the source does not give is nil.
type Hour struct {
	Time          time.Time
	Temperature   *float64 // °C
	Humidity      *float64 // % relative
	Precipitation *float64 // mm in the hour before Time
	WindSpeed     *float64 // m/s
	CloudCover    *float64 // %
}

// Provider is a public weather forecast for a point.
type Provider interface {
	// Name is stored with every forecast, e.g. "open-meteo".
	Name() string
	Hourly(ctx context.Context, latitude, longitude float64) ([]Hour, error)
}

// store is the part of the database the service uses. *db.Queries is the real one.
type store interface {
	ListOrchardsDueForForecast(ctx context.Context, arg db.ListOrchardsDueForForecastParams) ([]db.ListOrchardsDueForForecastRow, error)
	InsertForecasts(ctx context.Context, arg []db.InsertForecastsParams) (int64, error)
}

type Service struct {
	queries  store
	provider Provider
}

func New(pool *pgxpool.Pool, provider Provider) *Service {
	return &Service{queries: db.New(pool), provider: provider}
}

// Run fetches forecasts for the orchards that are due until ctx is cancelled.
func (s *Service) Run(ctx context.Context) {
	s.refresh(ctx, time.Now())

	ticker := time.NewTicker(checkInterval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			slog.Info("forecast stopped")
			return
		case now := <-ticker.C:
			s.refresh(ctx, now)
		}
	}
}

func (s *Service) refresh(ctx context.Context, now time.Time) {
	issued := pgtype.Timestamptz{Time: now.UTC().Truncate(time.Second), Valid: true}
	source := s.provider.Name()

	due, err := s.queries.ListOrchardsDueForForecast(ctx, db.ListOrchardsDueForForecastParams{
		Source:     source,
		FreshAfter: pgtype.Timestamptz{Time: issued.Time.Add(-refreshAfter), Valid: true},
	})
	if err != nil {
		slog.Error("forecast: listing orchards failed", "error", err)
		return
	}

	for _, orchard := range due {
		hours, err := s.provider.Hourly(ctx, orchard.Latitude, orchard.Longitude)
		if err != nil {
			// The orchard stays due, so the next check tries again.
			slog.Error("forecast: fetch failed", "orchard", orchard.ID, "error", err)
			continue
		}
		rows := make([]db.InsertForecastsParams, len(hours))
		for i, hour := range hours {
			rows[i] = db.InsertForecastsParams{
				OrchardID:     orchard.ID,
				Source:        source,
				IssuedAt:      issued,
				ValidAt:       pgtype.Timestamptz{Time: hour.Time, Valid: true},
				Temperature:   hour.Temperature,
				Humidity:      hour.Humidity,
				Precipitation: hour.Precipitation,
				WindSpeed:     hour.WindSpeed,
				CloudCover:    hour.CloudCover,
			}
		}
		if _, err := s.queries.InsertForecasts(ctx, rows); err != nil {
			slog.Error("forecast: insert failed", "orchard", orchard.ID, "error", err)
		}
	}
}
