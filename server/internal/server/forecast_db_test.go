package server

import (
	"context"
	"math"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"

	db "server/internal/db/sqlc"
)

// Runs the forecast against a real database (see alert_test.go): migration
// 014, the queries the forecast worker uses and the endpoint together.
func TestOrchardForecastOnRealDatabase(t *testing.T) {
	api := newAPI(t, Config{})
	ctx := context.Background()
	queries := db.New(api.pool)
	owner := "user_test_" + uuid.NewString()
	viewer := "user_test_" + uuid.NewString()
	stranger := "user_test_" + uuid.NewString()

	orchard := api.createOrchard(owner)
	api.addMember(orchard.Id, viewer, "viewer")
	path := "/orchards/" + orchard.Id.String() + "/forecast"

	now := time.Now().UTC().Truncate(time.Second)
	freshAfter := pgtype.Timestamptz{Time: now.Add(-3 * time.Hour), Valid: true}
	// Other tests leave orchards behind too, so only this one is looked for.
	due := func() (db.ListOrchardsDueForForecastRow, bool) {
		t.Helper()
		rows, err := queries.ListOrchardsDueForForecast(ctx, db.ListOrchardsDueForForecastParams{
			Source: "open-meteo", FreshAfter: freshAfter,
		})
		if err != nil {
			t.Fatal(err)
		}
		for _, row := range rows {
			if row.ID == orchard.Id {
				return row, true
			}
		}
		return db.ListOrchardsDueForForecastRow{}, false
	}
	near := func(got, want float64) bool { return math.Abs(got-want) < 1e-9 }

	// An orchard that lies nowhere cannot have a forecast.
	var first, second StationCredentials
	api.call(owner, "POST", "/stations", StationCreate{OrchardId: orchard.Id, Name: "Row 3"}, 201, &first)
	api.call(owner, "POST", "/stations", StationCreate{OrchardId: orchard.Id, Name: "Row 4"}, 201, &second)
	if row, ok := due(); ok {
		t.Fatalf("orchard without plot or placed station is due at %+v", row)
	}

	// Without a plot it lies in the middle of its placed stations.
	api.call(owner, "PUT", "/stations/"+first.Id.String()+"/location",
		StationLocation{Latitude: 46.52, Longitude: 11.23}, 200, nil)
	api.call(owner, "PUT", "/stations/"+second.Id.String()+"/location",
		StationLocation{Latitude: 46.54, Longitude: 11.25}, 200, nil)
	if row, ok := due(); !ok || !near(row.Latitude, 46.53) || !near(row.Longitude, 11.24) {
		t.Fatalf("orchard with two placed stations due = %v at %+v, want 46.53, 11.24", ok, row)
	}

	// With a plot it lies in the middle of that, wherever the stations are.
	// The outline is [longitude, latitude] corners.
	if _, err := api.pool.Exec(ctx,
		`UPDATE orchard SET parcel_municipality = 812, parcel_number = '464/2',
		     plot_outline = '[[11.10, 46.60], [11.12, 46.60], [11.12, 46.62], [11.10, 46.62]]'
		 WHERE id = $1`, orchard.Id); err != nil {
		t.Fatal(err)
	}
	if row, ok := due(); !ok || !near(row.Latitude, 46.61) || !near(row.Longitude, 11.11) {
		t.Fatalf("orchard with a plot due = %v at %+v, want 46.61, 11.11", ok, row)
	}

	var empty Forecast
	api.call(viewer, "GET", path, nil, 200, &empty)
	if len(empty.Hours) != 0 || empty.Source != nil {
		t.Fatalf("forecast before any fetch = %+v, want no hours", empty)
	}

	// Two fetches for the coming hour, and one for an hour that has passed.
	thisHour := now.Truncate(time.Hour)
	value := func(v float64) *float64 { return &v }
	row := func(issued, valid time.Time, temperature float64) db.InsertForecastsParams {
		return db.InsertForecastsParams{
			OrchardID:     orchard.Id,
			Source:        "open-meteo",
			IssuedAt:      pgtype.Timestamptz{Time: issued, Valid: true},
			ValidAt:       pgtype.Timestamptz{Time: valid, Valid: true},
			Temperature:   value(temperature),
			Precipitation: value(0.5),
		}
	}
	inserted, err := queries.InsertForecasts(ctx, []db.InsertForecastsParams{
		row(now.Add(-6*time.Hour), thisHour.Add(-2*time.Hour), 4),
		row(now.Add(-6*time.Hour), thisHour.Add(time.Hour), -1),
		row(now, thisHour.Add(time.Hour), -2),
	})
	if err != nil || inserted != 3 {
		t.Fatalf("InsertForecasts = %d, %v, want 3 rows", inserted, err)
	}

	if _, ok := due(); ok {
		t.Fatal("orchard is still due right after a forecast was stored for it")
	}

	// The app gets the newest forecast per hour, from the current hour on.
	var forecast Forecast
	api.call(viewer, "GET", path, nil, 200, &forecast)
	if len(forecast.Hours) != 1 {
		t.Fatalf("got %d hours, want only the coming one: %+v", len(forecast.Hours), forecast.Hours)
	}
	hour := forecast.Hours[0]
	if hour.Time != thisHour.Add(time.Hour).Format(time.RFC3339) {
		t.Errorf("hour is %s, want %s", hour.Time, thisHour.Add(time.Hour).Format(time.RFC3339))
	}
	if hour.Temperature == nil || *hour.Temperature != -2 {
		t.Errorf("temperature = %v, want -2 from the newer fetch", hour.Temperature)
	}
	if hour.Precipitation == nil || *hour.Precipitation != 0.5 || hour.Humidity != nil {
		t.Errorf("precipitation = %v, humidity = %v, want 0.5 and none", hour.Precipitation, hour.Humidity)
	}
	if forecast.Source == nil || *forecast.Source != "open-meteo" ||
		forecast.IssuedAt == nil || *forecast.IssuedAt != now.Format(time.RFC3339) {
		t.Errorf("source = %v, issued_at = %v, want open-meteo at %s", forecast.Source, forecast.IssuedAt, now.Format(time.RFC3339))
	}

	api.call(stranger, "GET", path, nil, 404, nil)
}
