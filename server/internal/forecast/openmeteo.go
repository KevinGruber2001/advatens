package forecast

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"time"
)

const openMeteoURL = "https://api.open-meteo.com/v1/forecast"

// OpenMeteo reads forecasts from open-meteo.com. Its data is CC BY 4.0, so
// wherever a forecast is shown, Open-Meteo is named as the source.
type OpenMeteo struct {
	HTTP *http.Client
	URL  string
}

func NewOpenMeteo() *OpenMeteo {
	return &OpenMeteo{HTTP: &http.Client{Timeout: 10 * time.Second}, URL: openMeteoURL}
}

func (o *OpenMeteo) Name() string { return "open-meteo" }

// Hourly returns the next 72 hours, starting with the current one.
func (o *OpenMeteo) Hourly(ctx context.Context, latitude, longitude float64) ([]Hour, error) {
	// Three decimals are about 100 m: far finer than the model's grid, and
	// the orchard's exact position stays with us.
	query := url.Values{
		"latitude":        {strconv.FormatFloat(latitude, 'f', 3, 64)},
		"longitude":       {strconv.FormatFloat(longitude, 'f', 3, 64)},
		"hourly":          {"temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,cloud_cover"},
		"forecast_hours":  {"72"},
		"timeformat":      {"unixtime"},
		"wind_speed_unit": {"ms"},
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, o.URL+"?"+query.Encode(), nil)
	if err != nil {
		return nil, err
	}
	resp, err := o.HTTP.Do(req)
	if err != nil {
		return nil, fmt.Errorf("open-meteo: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("open-meteo: status %d", resp.StatusCode)
	}

	var body struct {
		Hourly struct {
			Time          []int64    `json:"time"`
			Temperature   []*float64 `json:"temperature_2m"`
			Humidity      []*float64 `json:"relative_humidity_2m"`
			Precipitation []*float64 `json:"precipitation"`
			WindSpeed     []*float64 `json:"wind_speed_10m"`
			CloudCover    []*float64 `json:"cloud_cover"`
		} `json:"hourly"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&body); err != nil {
		return nil, fmt.Errorf("open-meteo: decode: %w", err)
	}

	at := func(values []*float64, i int) *float64 {
		if i < len(values) {
			return values[i]
		}
		return nil
	}
	hours := make([]Hour, len(body.Hourly.Time))
	for i, unix := range body.Hourly.Time {
		hours[i] = Hour{
			Time:          time.Unix(unix, 0).UTC(),
			Temperature:   at(body.Hourly.Temperature, i),
			Humidity:      at(body.Hourly.Humidity, i),
			Precipitation: at(body.Hourly.Precipitation, i),
			WindSpeed:     at(body.Hourly.WindSpeed, i),
			CloudCover:    at(body.Hourly.CloudCover, i),
		}
	}
	return hours, nil
}
