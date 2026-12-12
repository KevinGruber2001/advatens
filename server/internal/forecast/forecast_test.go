package forecast

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/google/uuid"

	db "server/internal/db/sqlc"
)

// What Open-Meteo answers for one point: three hours, the last without a
// humidity value.
const openMeteoJSON = `{"latitude":46.499,"longitude":11.347,"elevation":283.0,
	"hourly_units":{"time":"unixtime","temperature_2m":"°C"},
	"hourly":{"time":[1797105600,1797109200,1797112800],
		"temperature_2m":[3.0,1.6,-1.2],
		"relative_humidity_2m":[52,63,null],
		"precipitation":[0.00,0.40,0.00],
		"wind_speed_10m":[2.61,2.50,2.77],
		"cloud_cover":[0,100,0]}}`

func TestOpenMeteoHourly(t *testing.T) {
	var asked map[string][]string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		asked = r.URL.Query()
		w.Write([]byte(openMeteoJSON))
	}))
	t.Cleanup(srv.Close)
	client := &OpenMeteo{HTTP: srv.Client(), URL: srv.URL}

	hours, err := client.Hourly(context.Background(), 46.4990271, 11.3468412)
	if err != nil {
		t.Fatalf("Hourly: %v", err)
	}

	// The position is sent rounded, and wind is asked for in the unit it is stored in.
	if got := asked["latitude"][0]; got != "46.499" {
		t.Errorf("latitude asked = %q", got)
	}
	if got := asked["longitude"][0]; got != "11.347" {
		t.Errorf("longitude asked = %q", got)
	}
	if got := asked["wind_speed_unit"][0]; got != "ms" {
		t.Errorf("wind_speed_unit asked = %q", got)
	}

	if len(hours) != 3 {
		t.Fatalf("got %d hours, want 3", len(hours))
	}
	if want := time.Unix(1797109200, 0).UTC(); !hours[1].Time.Equal(want) {
		t.Errorf("second hour is %v, want %v", hours[1].Time, want)
	}
	if hours[2].Temperature == nil || *hours[2].Temperature != -1.2 {
		t.Errorf("third temperature = %v, want -1.2", hours[2].Temperature)
	}
	if hours[1].Precipitation == nil || *hours[1].Precipitation != 0.4 {
		t.Errorf("second precipitation = %v, want 0.4", hours[1].Precipitation)
	}
	if hours[2].Humidity != nil {
		t.Errorf("third humidity = %v, want none", *hours[2].Humidity)
	}
}

func TestOpenMeteoHourlyFailsOnErrorStatus(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, `{"error":true,"reason":"too many requests"}`, http.StatusTooManyRequests)
	}))
	t.Cleanup(srv.Close)
	client := &OpenMeteo{HTTP: srv.Client(), URL: srv.URL}

	if _, err := client.Hourly(context.Background(), 46.5, 11.35); err == nil {
		t.Fatal("Hourly succeeded on a 429")
	}
}

type fakeStore struct {
	due        []db.ListOrchardsDueForForecastRow
	freshAfter time.Time
	inserted   []db.InsertForecastsParams
}

func (f *fakeStore) ListOrchardsDueForForecast(_ context.Context, arg db.ListOrchardsDueForForecastParams) ([]db.ListOrchardsDueForForecastRow, error) {
	f.freshAfter = arg.FreshAfter.Time
	return f.due, nil
}

func (f *fakeStore) InsertForecasts(_ context.Context, arg []db.InsertForecastsParams) (int64, error) {
	f.inserted = append(f.inserted, arg...)
	return int64(len(arg)), nil
}

// fakeProvider forecasts one hour of 5 °C everywhere but at latitude 0, where it fails.
type fakeProvider struct{ hour time.Time }

func (fakeProvider) Name() string { return "fake" }

func (p fakeProvider) Hourly(_ context.Context, latitude, _ float64) ([]Hour, error) {
	if latitude == 0 {
		return nil, errors.New("no answer")
	}
	temperature := 5.0
	return []Hour{{Time: p.hour, Temperature: &temperature}}, nil
}

func TestRefreshStoresForecastsAsIssued(t *testing.T) {
	now := time.Date(2026, 4, 10, 6, 30, 0, 0, time.UTC)
	hour := now.Add(2 * time.Hour).Truncate(time.Hour)
	failing, working := uuid.New(), uuid.New()
	store := &fakeStore{due: []db.ListOrchardsDueForForecastRow{
		{ID: failing, Latitude: 0, Longitude: 11.3},
		{ID: working, Latitude: 46.5, Longitude: 11.3},
	}}
	service := &Service{queries: store, provider: fakeProvider{hour: hour}}

	service.refresh(context.Background(), now)

	if want := now.Add(-refreshAfter); !store.freshAfter.Equal(want) {
		t.Errorf("asked for orchards without a forecast since %v, want %v", store.freshAfter, want)
	}
	// One orchard failing must not keep the others from getting theirs.
	if len(store.inserted) != 1 {
		t.Fatalf("inserted %d rows, want 1", len(store.inserted))
	}
	row := store.inserted[0]
	if row.OrchardID != working || row.Source != "fake" {
		t.Errorf("row is for orchard %v from %q", row.OrchardID, row.Source)
	}
	if !row.IssuedAt.Time.Equal(now) || !row.ValidAt.Time.Equal(hour) {
		t.Errorf("row issued %v for %v, want %v for %v", row.IssuedAt.Time, row.ValidAt.Time, now, hour)
	}
	if row.Temperature == nil || *row.Temperature != 5 {
		t.Errorf("temperature = %v, want 5", row.Temperature)
	}
}
