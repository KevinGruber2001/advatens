package server

import (
	"context"
	"log"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	db "server/internal/db/sqlc"
)

func (s Server) GetOrchardForecast(ctx context.Context, request GetOrchardForecastRequestObject) (GetOrchardForecastResponseObject, error) {
	rows, err := s.queries.GetLatestForecast(ctx, db.GetLatestForecastParams{
		OrchardID: request.OrchardId,
		FromTime:  pgtype.Timestamptz{Time: time.Now().Truncate(time.Hour), Valid: true},
	})
	if err != nil {
		log.Printf("Error getting forecast: %s", err)
		return nil, err
	}

	forecast := Forecast{Hours: make([]ForecastHour, len(rows))}
	var newest time.Time
	for i, row := range rows {
		forecast.Hours[i] = ForecastHour{
			Time:          row.ValidAt.Time.UTC().Format(time.RFC3339),
			Temperature:   float32Ptr(row.Temperature),
			Humidity:      float32Ptr(row.Humidity),
			Precipitation: float32Ptr(row.Precipitation),
			WindSpeed:     float32Ptr(row.WindSpeed),
			CloudCover:    float32Ptr(row.CloudCover),
		}
		// The hours can come from different fetches when the last one failed part-way.
		if row.IssuedAt.Time.After(newest) {
			newest = row.IssuedAt.Time
			issued := newest.UTC().Format(time.RFC3339)
			forecast.IssuedAt = &issued
			forecast.Source = &rows[i].Source
		}
	}

	return GetOrchardForecast200JSONResponse(forecast), nil
}

func float32Ptr(value *float64) *float32 {
	if value == nil {
		return nil
	}
	f := float32(*value)
	return &f
}
