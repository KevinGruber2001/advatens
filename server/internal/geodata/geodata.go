// Package geodata looks up land in the open geodata of the Autonomous Province
// of Bolzano – South Tyrol (catalogue: https://geonetwork1.civis.bz.it/).
package geodata

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"time"
)

const (
	cadastreURL = "https://geoservices5.civis.bz.it/geoserver/ows"
	fieldsURL   = "https://geoservices6.civis.bz.it/geoserver/p_bz-Agriculture/ows"
)

var (
	// ErrNoParcel means the land registry has no such parcel in that municipality.
	ErrNoParcel = errors.New("no such parcel in that municipality")
	// ErrNoPlot means the parcel exists but the farm register has no cultivated plot on it.
	ErrNoPlot = errors.New("that parcel has no cultivated plot in the farm register")
)

// Point is a position as longitude, latitude (WGS84).
type Point [2]float64

// Plot is one cultivated plot from the provincial farm register (LAFIS).
type Plot struct {
	// Outline is the plot's outer boundary, closed (first point repeated last).
	Outline []Point
	// Area in square metres as registered, if the register gives one.
	Area *float64
}

// Client queries the province's WFS services.
type Client struct {
	HTTP        *http.Client
	CadastreURL string
	FieldsURL   string
}

func NewClient() *Client {
	return &Client{
		HTTP:        &http.Client{Timeout: 10 * time.Second},
		CadastreURL: cadastreURL,
		FieldsURL:   fieldsURL,
	}
}

// FindPlot returns the cultivated plot that a land-registry parcel lies on.
//
// The farm register has no number a farmer would know (its ids are re-issued
// with every import), so the parcel is found in the cadastre first and the
// plot covering it is then taken from the register.
func (c *Client) FindPlot(ctx context.Context, municipality int32, number string) (Plot, error) {
	parcels, err := c.features(ctx, c.CadastreURL, url.Values{
		"typeNames":    {"p_bz-Cadastre:ParcelsAggregate"},
		"srsName":      {"EPSG:25832"},
		"propertyName": {"PART_SHAPE"},
		"CQL_FILTER": {fmt.Sprintf("PART_CCAT_CODICE=%d AND PART_CODICE='%s'",
			municipality, strings.ReplaceAll(number, "'", "''"))},
	})
	if err != nil {
		return Plot{}, err
	}
	if len(parcels) == 0 {
		return Plot{}, ErrNoParcel
	}
	parcel, err := parcels[0].outerRing()
	if err != nil {
		return Plot{}, err
	}

	// The filter is evaluated in the register's own grid, the one the parcel was just fetched in.
	inside := interiorPoint(parcel)
	plots, err := c.features(ctx, c.FieldsURL, url.Values{
		"typeNames":  {"p_bz-Agriculture:Fields-Used"},
		"srsName":    {"EPSG:3857"}, // the service rounds EPSG:4326 output to ~10 m
		"CQL_FILTER": {fmt.Sprintf("INTERSECTS(SHAPE, POINT(%f %f))", inside[0], inside[1])},
	})
	if err != nil {
		return Plot{}, err
	}
	if len(plots) == 0 {
		return Plot{}, ErrNoPlot
	}
	ring, err := plots[0].outerRing()
	if err != nil {
		return Plot{}, err
	}

	outline := make([]Point, len(ring))
	for i, p := range ring {
		outline[i] = fromMercator(p)
	}
	return Plot{Outline: outline, Area: plots[0].Properties.Area}, nil
}

type feature struct {
	Properties struct {
		Area *float64 `json:"AREA"`
	} `json:"properties"`
	Geometry struct {
		Type        string          `json:"type"`
		Coordinates json.RawMessage `json:"coordinates"`
	} `json:"geometry"`
}

// outerRing is the outer boundary of the feature's (first) polygon.
func (f feature) outerRing() ([][2]float64, error) {
	var rings [][][2]float64
	switch f.Geometry.Type {
	case "Polygon":
		if err := json.Unmarshal(f.Geometry.Coordinates, &rings); err != nil {
			return nil, fmt.Errorf("geodata: reading polygon: %w", err)
		}
	case "MultiPolygon":
		var polygons [][][][2]float64
		if err := json.Unmarshal(f.Geometry.Coordinates, &polygons); err != nil {
			return nil, fmt.Errorf("geodata: reading multipolygon: %w", err)
		}
		if len(polygons) > 0 {
			rings = polygons[0]
		}
	default:
		return nil, fmt.Errorf("geodata: unexpected geometry type %q", f.Geometry.Type)
	}
	if len(rings) == 0 || len(rings[0]) < 4 {
		return nil, errors.New("geodata: feature has no usable outline")
	}
	return rings[0], nil
}

func (c *Client) features(ctx context.Context, endpoint string, params url.Values) ([]feature, error) {
	params.Set("service", "WFS")
	params.Set("version", "2.0.0")
	params.Set("request", "GetFeature")
	params.Set("outputFormat", "application/json")
	params.Set("count", "1")

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint+"?"+params.Encode(), nil)
	if err != nil {
		return nil, err
	}
	res, err := c.HTTP.Do(req)
	if err != nil {
		return nil, fmt.Errorf("geodata: %w", err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("geodata: %s answered %s", endpoint, res.Status)
	}
	var collection struct {
		Features []feature `json:"features"`
	}
	if err := json.NewDecoder(res.Body).Decode(&collection); err != nil {
		return nil, fmt.Errorf("geodata: reading answer of %s: %w", endpoint, err)
	}
	return collection.Features, nil
}

// interiorPoint is a point guaranteed to lie inside the ring, also for L-shaped or curved parcels.
func interiorPoint(ring [][2]float64) [2]float64 {
	var area, cx, cy float64
	for i := 0; i < len(ring)-1; i++ {
		cross := ring[i][0]*ring[i+1][1] - ring[i+1][0]*ring[i][1]
		area += cross
		cx += (ring[i][0] + ring[i+1][0]) * cross
		cy += (ring[i][1] + ring[i+1][1]) * cross
	}
	centre := [2]float64{cx / (3 * area), cy / (3 * area)}
	if contains(ring, centre) {
		return centre
	}
	// Otherwise take the middle of the first stretch a horizontal line through the centre spends inside.
	var crossings []float64
	for i := 0; i < len(ring)-1; i++ {
		a, b := ring[i], ring[i+1]
		if (a[1] > centre[1]) != (b[1] > centre[1]) {
			crossings = append(crossings, a[0]+(centre[1]-a[1])/(b[1]-a[1])*(b[0]-a[0]))
		}
	}
	if len(crossings) < 2 {
		return centre
	}
	sort.Float64s(crossings)
	return [2]float64{(crossings[0] + crossings[1]) / 2, centre[1]}
}

func contains(ring [][2]float64, p [2]float64) bool {
	hit := false
	for i, j := 0, len(ring)-1; i < len(ring); j, i = i, i+1 {
		a, b := ring[i], ring[j]
		if (a[1] > p[1]) != (b[1] > p[1]) && p[0] < (b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0] {
			hit = !hit
		}
	}
	return hit
}

// fromMercator converts Web Mercator metres (EPSG:3857) to longitude, latitude.
func fromMercator(p [2]float64) Point {
	const radius = 6378137.0
	lon := p[0] / radius * 180 / math.Pi
	lat := (2*math.Atan(math.Exp(p[1]/radius)) - math.Pi/2) * 180 / math.Pi
	return Point{lon, lat}
}
