package alerting

import db "server/internal/db/sqlc"

// hysteresis is how far a value has to move back past the threshold before
// an open incident resolves. Without it a reading hovering around the
// threshold would fire and resolve on alternating uplinks.
var hysteresis = map[db.MetricType]float64{
	db.MetricTypeTemperature:  0.5,  // °C
	db.MetricTypeSoilMoisture: 2,    // %
	db.MetricTypeHumidity:     2,    // %
	db.MetricTypePh:           0.1,  // pH
	db.MetricTypeBatteryLevel: 0.05, // V
}

// breached reports whether a reading should open an incident.
func breached(comparison string, threshold, value float64) bool {
	if comparison == ComparisonAbove {
		return value > threshold
	}
	return value < threshold
}

// recovered reports whether a reading is back on the good side of the
// threshold by at least the metric's hysteresis, which resolves an incident.
func recovered(metric db.MetricType, comparison string, threshold, value float64) bool {
	margin := hysteresis[metric]
	if comparison == ComparisonAbove {
		return value <= threshold-margin
	}
	return value >= threshold+margin
}
