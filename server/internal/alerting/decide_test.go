package alerting

import (
	"testing"

	db "server/internal/db/sqlc"
)

func TestBreached(t *testing.T) {
	tests := []struct {
		name       string
		comparison string
		threshold  float64
		value      float64
		want       bool
	}{
		{"below: under the threshold", ComparisonBelow, 3, 2.9, true},
		{"below: exactly at the threshold", ComparisonBelow, 3, 3, false},
		{"below: over the threshold", ComparisonBelow, 3, 5, false},
		{"above: over the threshold", ComparisonAbove, 30, 30.1, true},
		{"above: exactly at the threshold", ComparisonAbove, 30, 30, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := breached(tt.comparison, tt.threshold, tt.value); got != tt.want {
				t.Errorf("breached() = %v, want %v", got, tt.want)
			}
		})
	}
}

func TestRecovered(t *testing.T) {
	temp := db.MetricTypeTemperature // hysteresis 0.5 °C
	tests := []struct {
		name       string
		comparison string
		threshold  float64
		value      float64
		want       bool
	}{
		{"below: still breached", ComparisonBelow, 3, 1, false},
		{"below: inside the hysteresis band", ComparisonBelow, 3, 3.2, false},
		{"below: past the hysteresis band", ComparisonBelow, 3, 3.5, true},
		{"above: inside the hysteresis band", ComparisonAbove, 30, 29.8, false},
		{"above: past the hysteresis band", ComparisonAbove, 30, 29.5, true},
		// The threshold was lowered while the incident was open: the next
		// reading is judged against the new value.
		{"below: threshold lowered under the reading", ComparisonBelow, 0, 2, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := recovered(temp, tt.comparison, tt.threshold, tt.value); got != tt.want {
				t.Errorf("recovered() = %v, want %v", got, tt.want)
			}
		})
	}
}
