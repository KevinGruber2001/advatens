package geodata

import (
	"context"
	"errors"
	"os"
	"testing"
)

// Asks the province's real services. Opt in with GEODATA_LIVE=1; skipped otherwise so the
// normal test run needs no network.
func TestFindPlotLive(t *testing.T) {
	if os.Getenv("GEODATA_LIVE") == "" {
		t.Skip("set GEODATA_LIVE=1 to query the provincial services")
	}
	client := NewClient()

	plot, err := client.FindPlot(context.Background(), 812, "464/2") // Terlan
	if err != nil {
		t.Fatalf("Terlan 464/2: %v", err)
	}
	if len(plot.Outline) < 4 || plot.Area == nil {
		t.Fatalf("Terlan 464/2 came back as %d points, area %v", len(plot.Outline), plot.Area)
	}
	t.Logf("Terlan 464/2: %d points, %.0f m², first point %v", len(plot.Outline), *plot.Area, plot.Outline[0])

	if _, err := client.FindPlot(context.Background(), 812, "99999"); !errors.Is(err, ErrNoParcel) {
		t.Errorf("Terlan 99999: got %v, want ErrNoParcel", err)
	}
}
