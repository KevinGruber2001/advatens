package server

import (
	"math"
	"testing"

	db "server/internal/db/sqlc"
)

func ptr(v float64) *float64 { return &v }

func TestValidateStationLocation(t *testing.T) {
	tests := []struct {
		name    string
		loc     StationLocation
		wantErr bool
	}{
		{"typical orchard", StationLocation{Latitude: 46.6213, Longitude: 11.1574, AccuracyM: ptr(4.5)}, false},
		{"no accuracy (pin placed by hand)", StationLocation{Latitude: -33.9, Longitude: 18.4}, false},
		{"range edges", StationLocation{Latitude: 90, Longitude: -180, AccuracyM: ptr(0)}, false},
		{"latitude too high", StationLocation{Latitude: 90.0001, Longitude: 0}, true},
		{"latitude too low", StationLocation{Latitude: -91, Longitude: 0}, true},
		{"longitude too high", StationLocation{Latitude: 0, Longitude: 180.0001}, true},
		{"longitude too low", StationLocation{Latitude: 0, Longitude: -181}, true},
		{"swapped lat/lng outside range", StationLocation{Latitude: 151.2, Longitude: -33.9}, true},
		{"NaN latitude", StationLocation{Latitude: math.NaN(), Longitude: 0}, true},
		{"infinite longitude", StationLocation{Latitude: 0, Longitude: math.Inf(1)}, true},
		{"negative accuracy", StationLocation{Latitude: 0, Longitude: 0, AccuracyM: ptr(-1)}, true},
		{"infinite accuracy", StationLocation{Latitude: 0, Longitude: 0, AccuracyM: ptr(math.Inf(1))}, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := validateStationLocation(tt.loc)
			if (err != nil) != tt.wantErr {
				t.Errorf("validateStationLocation(%+v) error = %v, wantErr %v", tt.loc, err, tt.wantErr)
			}
		})
	}
}

func TestStationToDomainLocation(t *testing.T) {
	t.Run("unplaced station has no location", func(t *testing.T) {
		got := StationToDomain(db.Station{Name: "unplaced"})
		if got.Location != nil {
			t.Errorf("Location = %+v, want nil", got.Location)
		}
	})

	t.Run("placed station carries coordinates and accuracy", func(t *testing.T) {
		got := StationToDomain(db.Station{
			Latitude:          ptr(46.6213),
			Longitude:         ptr(11.1574),
			LocationAccuracyM: ptr(4.5),
		})
		if got.Location == nil {
			t.Fatal("Location = nil, want coordinates")
		}
		if got.Location.Latitude != 46.6213 || got.Location.Longitude != 11.1574 {
			t.Errorf("coordinates = (%v, %v), want (46.6213, 11.1574)", got.Location.Latitude, got.Location.Longitude)
		}
		if got.Location.AccuracyM == nil || *got.Location.AccuracyM != 4.5 {
			t.Errorf("AccuracyM = %v, want 4.5", got.Location.AccuracyM)
		}
	})

	t.Run("hand-placed station has no accuracy", func(t *testing.T) {
		got := StationToDomain(db.Station{Latitude: ptr(1), Longitude: ptr(2)})
		if got.Location == nil || got.Location.AccuracyM != nil {
			t.Errorf("Location = %+v, want coordinates without accuracy", got.Location)
		}
	})
}
