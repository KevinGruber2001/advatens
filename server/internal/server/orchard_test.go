package server

import (
	"context"
	"errors"
	"net/http"
	"testing"

	"server/internal/geodata"
)

// fakePlots answers every lookup the same way and counts how often it was asked.
type fakePlots struct {
	plot  geodata.Plot
	err   error
	calls int
}

func (f *fakePlots) FindPlot(context.Context, int32, string) (geodata.Plot, error) {
	f.calls++
	return f.plot, f.err
}

func TestLocateWithoutParcelStoresNothing(t *testing.T) {
	plots := &fakePlots{}
	location, err := Server{plots: plots}.locate(context.Background(), nil)
	if err != nil || location.municipality != nil || location.number != nil || location.outline != nil {
		t.Fatalf("no parcel should give an empty location, got %+v, %v", location, err)
	}
	if plots.calls != 0 {
		t.Error("no parcel must not be looked up")
	}
}

func TestLocateStoresParcelAndPlot(t *testing.T) {
	area := 17800.5
	plots := &fakePlots{plot: geodata.Plot{
		Outline: []geodata.Point{{11.22, 46.51}, {11.23, 46.51}, {11.23, 46.52}, {11.22, 46.51}},
		Area:    &area,
	}}

	for _, number := range []string{"464", "464/2", ".1384", ".12/3"} {
		location, err := Server{plots: plots}.locate(context.Background(), &Parcel{Municipality: 812, Number: number})
		if err != nil {
			t.Errorf("parcel %q should be accepted: %v", number, err)
			continue
		}
		if *location.municipality != 812 || *location.number != number || *location.area != area {
			t.Errorf("parcel %q came back as %d %q, area %v", number, *location.municipality, *location.number, *location.area)
		}
		if got := string(location.outline); got != "[[11.22,46.51],[11.23,46.51],[11.23,46.52],[11.22,46.51]]" {
			t.Errorf("outline stored as %s", got)
		}
	}
}

func TestLocateRejectsMalformedParcelsWithoutLookingThemUp(t *testing.T) {
	plots := &fakePlots{}
	rejected := []Parcel{
		{Municipality: 0, Number: "464/2"},
		{Municipality: 812, Number: ""},
		{Municipality: 812, Number: "464/"},
		{Municipality: 812, Number: "464 2"},
		{Municipality: 812, Number: "' OR 1=1"},
		{Municipality: 812, Number: "12345678901234567"},
	}
	for _, parcel := range rejected {
		if _, err := (Server{plots: plots}).locate(context.Background(), &parcel); !errors.Is(err, errInvalidParcel) {
			t.Errorf("parcel %+v: got %v, want errInvalidParcel", parcel, err)
		}
	}
	if plots.calls != 0 {
		t.Errorf("malformed parcels were sent to the province %d times", plots.calls)
	}
}

func TestLocateFailureStatus(t *testing.T) {
	parcel := &Parcel{Municipality: 812, Number: "99999"}
	cases := []struct {
		err  error
		want int
		key  ErrorKey
	}{
		{errInvalidParcel, http.StatusBadRequest, ParcelNumberInvalid},
		{geodata.ErrNoParcel, http.StatusBadRequest, ParcelNotFound},
		{geodata.ErrNoPlot, http.StatusBadRequest, ParcelWithoutPlot},
		{errors.New("connection refused"), http.StatusServiceUnavailable, GeodataUnavailable},
	}
	for _, c := range cases {
		failure := locateFailure(c.err, parcel)
		if got := *failure.Code; got != c.want {
			t.Errorf("%v answered %d, want %d", c.err, got, c.want)
		}
		if got := *failure.Key; got != c.key {
			t.Errorf("%v answered key %q, want %q", c.err, got, c.key)
		}
	}
	if got := *locateFailure(geodata.ErrNoParcel, parcel).Message; got != "No parcel 99999 in that municipality." {
		t.Errorf("message = %q", got)
	}
}
