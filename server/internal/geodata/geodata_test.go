package geodata

import (
	"context"
	"errors"
	"math"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// An L-shaped parcel whose centroid lies outside it, in the cadastre's grid.
const parcelJSON = `{"features":[{"properties":{},"geometry":{"type":"MultiPolygon","coordinates":[[[
	[0,0],[10,0],[10,1],[1,1],[1,10],[0,10],[0,0]]]]}}]}`

// A plot near Terlan in Web Mercator metres.
const plotJSON = `{"features":[{"properties":{"AREA":17800.5},"geometry":{"type":"Polygon","coordinates":[[
	[1249000,5863000],[1249100,5863000],[1249100,5863200],[1249000,5863200],[1249000,5863000]]]}}]}`

const emptyJSON = `{"features":[]}`

// fakeProvince answers the cadastre and the farm register from canned bodies and records the filters asked.
func fakeProvince(t *testing.T, cadastre, fields string) (*Client, *[]string) {
	t.Helper()
	var filters []string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		filters = append(filters, r.URL.Query().Get("CQL_FILTER"))
		if strings.HasPrefix(r.URL.Path, "/cadastre") {
			w.Write([]byte(cadastre))
		} else {
			w.Write([]byte(fields))
		}
	}))
	t.Cleanup(srv.Close)
	return &Client{HTTP: srv.Client(), CadastreURL: srv.URL + "/cadastre", FieldsURL: srv.URL + "/fields"}, &filters
}

func TestFindPlot(t *testing.T) {
	client, filters := fakeProvince(t, parcelJSON, plotJSON)

	plot, err := client.FindPlot(context.Background(), 812, "464/2")
	if err != nil {
		t.Fatalf("FindPlot: %v", err)
	}

	if got := (*filters)[0]; got != "PART_CCAT_CODICE=812 AND PART_CODICE='464/2'" {
		t.Errorf("cadastre filter = %q", got)
	}
	// The centroid of the L (about 3.1, 3.1) is outside it, so the point asked for must have moved inside.
	if got := (*filters)[1]; !strings.HasPrefix(got, "INTERSECTS(SHAPE, POINT(0.5") {
		t.Errorf("register was asked at a point outside the parcel: %q", got)
	}

	if plot.Area == nil || *plot.Area != 17800.5 {
		t.Errorf("area = %v, want 17800.5", plot.Area)
	}
	if len(plot.Outline) != 5 || plot.Outline[0] != plot.Outline[4] {
		t.Fatalf("outline should be a closed ring of 5 points, got %v", plot.Outline)
	}
	// Those mercator metres are about 11.22° E, 46.51° N.
	lon, lat := plot.Outline[0][0], plot.Outline[0][1]
	if math.Abs(lon-11.22) > 0.01 || math.Abs(lat-46.51) > 0.01 {
		t.Errorf("first point = %.4f, %.4f; want about 11.22, 46.51", lon, lat)
	}
}

func TestFindPlotNotFound(t *testing.T) {
	client, _ := fakeProvince(t, emptyJSON, plotJSON)
	if _, err := client.FindPlot(context.Background(), 812, "99999"); !errors.Is(err, ErrNoParcel) {
		t.Errorf("unknown parcel: got %v, want ErrNoParcel", err)
	}

	client, _ = fakeProvince(t, parcelJSON, emptyJSON)
	if _, err := client.FindPlot(context.Background(), 812, "464/2"); !errors.Is(err, ErrNoPlot) {
		t.Errorf("parcel without plot: got %v, want ErrNoPlot", err)
	}
}

func TestFindPlotEscapesTheNumber(t *testing.T) {
	client, filters := fakeProvince(t, emptyJSON, emptyJSON)
	client.FindPlot(context.Background(), 812, "1' OR '1'='1")
	if got := (*filters)[0]; got != "PART_CCAT_CODICE=812 AND PART_CODICE='1'' OR ''1''=''1'" {
		t.Errorf("quote was not escaped: %q", got)
	}
}

func TestFindPlotServiceDown(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "boom", http.StatusBadGateway)
	}))
	defer srv.Close()
	client := &Client{HTTP: srv.Client(), CadastreURL: srv.URL, FieldsURL: srv.URL}

	_, err := client.FindPlot(context.Background(), 812, "464/2")
	if err == nil || errors.Is(err, ErrNoParcel) || errors.Is(err, ErrNoPlot) {
		t.Errorf("a failing service must not look like a missing parcel, got %v", err)
	}
}
