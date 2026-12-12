package forecast

import (
	"context"
	"os"
	"testing"
	"time"
)

// Asks the real Open-Meteo. Opt in with FORECAST_LIVE=1; skipped otherwise so
// the normal test run needs no network.
func TestOpenMeteoHourlyLive(t *testing.T) {
	if os.Getenv("FORECAST_LIVE") == "" {
		t.Skip("set FORECAST_LIVE=1 to query Open-Meteo")
	}

	hours, err := NewOpenMeteo().Hourly(context.Background(), 46.5, 11.35) // Bozen
	if err != nil {
		t.Fatalf("Bozen: %v", err)
	}
	if len(hours) != 72 {
		t.Fatalf("got %d hours, want 72", len(hours))
	}
	first := hours[0]
	if age := time.Since(first.Time); age < 0 || age > time.Hour {
		t.Errorf("first hour is %v, want the current hour", first.Time)
	}
	if first.Temperature == nil || first.Humidity == nil || first.Precipitation == nil ||
		first.WindSpeed == nil || first.CloudCover == nil {
		t.Fatalf("first hour misses a value: %+v", first)
	}
	t.Logf("Bozen at %s: %.1f °C, %.0f %% humidity, %.1f mm, %.1f m/s wind, %.0f %% cloud",
		first.Time.Format(time.RFC3339), *first.Temperature, *first.Humidity,
		*first.Precipitation, *first.WindSpeed, *first.CloudCover)
}
