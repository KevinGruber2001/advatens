package server

import (
	"context"
	"testing"

	"github.com/google/uuid"
)

// Runs the location endpoints against a real database (see alert_test.go):
// migration 012, the queries and the access check together.
func TestStationLocationOnRealDatabase(t *testing.T) {
	api := newAPI(t, Config{})
	owner := "user_test_" + uuid.NewString()
	viewer := "user_test_" + uuid.NewString()
	stranger := "user_test_" + uuid.NewString()

	orchard := api.createOrchard(owner)
	api.addMember(orchard.Id, viewer, "viewer")

	var created StationCredentials
	api.call(owner, "POST", "/stations", StationCreate{OrchardId: orchard.Id, Name: "Row 3"}, 201, &created)
	path := "/stations/" + created.Id.String() + "/location"

	getStation := func(user string) Station {
		t.Helper()
		var station Station
		api.call(user, "GET", "/stations/"+created.Id.String(), nil, 200, &station)
		return station
	}

	if got := getStation(owner).Location; got != nil {
		t.Fatalf("new station has location %+v, want none", got)
	}

	// Setting a location must not send the station back through the
	// ChirpStack reconciler, so mark it synced and check it stays that way.
	ctx := context.Background()
	if _, err := api.pool.Exec(ctx, "UPDATE station SET sync_status = 'synced' WHERE id = $1", created.Id); err != nil {
		t.Fatal(err)
	}

	accuracy := 4.5
	var saved Station
	api.call(owner, "PUT", path, StationLocation{Latitude: 46.52848, Longitude: 11.23878, AccuracyM: &accuracy}, 200, &saved)
	if saved.Location == nil || saved.Location.Latitude != 46.52848 || saved.Location.Longitude != 11.23878 ||
		saved.Location.AccuracyM == nil || *saved.Location.AccuracyM != 4.5 {
		t.Fatalf("PUT returned location %+v, want the one sent", saved.Location)
	}

	var syncStatus string
	if err := api.pool.QueryRow(ctx, "SELECT sync_status FROM station WHERE id = $1", created.Id).Scan(&syncStatus); err != nil {
		t.Fatal(err)
	}
	if syncStatus != "synced" {
		t.Errorf("sync_status = %q after setting a location, want it left at synced", syncStatus)
	}

	// The frontend reads stations through the orchard list.
	var orchards []Orchard
	api.call(viewer, "GET", "/orchards", nil, 200, &orchards)
	if len(orchards) != 1 || orchards[0].Stations == nil || len(*orchards[0].Stations) != 1 ||
		(*orchards[0].Stations)[0].Location == nil {
		t.Fatalf("orchard list does not carry the station's location: %+v", orchards)
	}

	// A hand-placed pin replaces the location as a whole, dropping the accuracy.
	// (Decoded into a fresh value: json.Unmarshal leaves fields the response
	// omits untouched, which would hide a stale accuracy.)
	var moved Station
	api.call(owner, "PUT", path, StationLocation{Latitude: 46.5281, Longitude: 11.23788}, 200, &moved)
	if moved.Location == nil || moved.Location.AccuracyM != nil || moved.Location.Latitude != 46.5281 {
		t.Errorf("after a hand-placed pin location = %+v, want new coordinates without accuracy", moved.Location)
	}
	var storedAccuracy *float64
	if err := api.pool.QueryRow(ctx, "SELECT location_accuracy_m FROM station WHERE id = $1", created.Id).Scan(&storedAccuracy); err != nil {
		t.Fatal(err)
	}
	if storedAccuracy != nil {
		t.Errorf("stored accuracy = %v after a hand-placed pin, want NULL", *storedAccuracy)
	}

	api.call(owner, "PUT", path, StationLocation{Latitude: 91, Longitude: 0}, 400, nil)
	api.call(viewer, "PUT", path, StationLocation{Latitude: 1, Longitude: 1}, 403, nil)
	api.call(viewer, "DELETE", path, nil, 403, nil)
	api.call(stranger, "PUT", path, StationLocation{Latitude: 1, Longitude: 1}, 404, nil)
	api.call(owner, "PUT", "/stations/"+uuid.NewString()+"/location", StationLocation{Latitude: 1, Longitude: 1}, 404, nil)
	if got := getStation(viewer).Location; got == nil || got.Latitude != 46.5281 {
		t.Errorf("rejected requests changed the location: %+v", got)
	}

	api.call(owner, "DELETE", path, nil, 204, nil)
	if got := getStation(owner).Location; got != nil {
		t.Errorf("location after DELETE = %+v, want none", got)
	}
}
