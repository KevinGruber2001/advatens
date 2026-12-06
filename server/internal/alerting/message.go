package alerting

import (
	"fmt"
	"strconv"
	"strings"
	"time"

	db "server/internal/db/sqlc"
)

// Message is one notification, ready to send.
type Message struct {
	Subject string
	Body    string
}

type metricText struct {
	label    string
	unit     string
	decimals int
}

var metricTexts = map[db.MetricType]metricText{
	db.MetricTypeTemperature:  {"Temperature", " °C", 1},
	db.MetricTypeSoilMoisture: {"Soil moisture", " %", 0},
	db.MetricTypeHumidity:     {"Humidity", " %", 0},
	db.MetricTypePh:           {"pH", "", 1},
	db.MetricTypeBatteryLevel: {"Battery voltage", " V", 2},
}

func formatValue(metric db.MetricType, v float64) string {
	mt := metricTexts[metric]
	s := strconv.FormatFloat(v, 'f', mt.decimals, 64)
	// A small negative reading rounds to "-0.0"; show it as plain zero.
	if strings.Trim(s, "-0.") == "" {
		s = strings.TrimPrefix(s, "-")
	}
	return s + mt.unit
}

func formatThreshold(metric db.MetricType, v float64) string {
	return strconv.FormatFloat(v, 'f', -1, 64) + metricTexts[metric].unit
}

func formatTime(t time.Time) string {
	return t.UTC().Format("2006-01-02 15:04") + " UTC"
}

// render writes the message for an incident that just fired or resolved.
// reading is the measurement that caused the change; nil for offline
// incidents.
func render(d db.GetAlertEventDetailRow, reading *Reading, appBaseURL string) Message {
	resolved := d.ResolvedAt.Valid

	subject := "[AgriNode] "
	if resolved {
		subject += "Resolved: "
	}
	subject += fmt.Sprintf("%s at %s", d.RuleName, d.StationName)

	var body strings.Builder
	if resolved {
		fmt.Fprintf(&body, "The alert \"%s\" at station %s (%s) has resolved.\n\n", d.RuleName, d.StationName, d.OrchardName)
	} else {
		fmt.Fprintf(&body, "The alert \"%s\" is firing at station %s (%s).\n\n", d.RuleName, d.StationName, d.OrchardName)
	}

	switch {
	case d.Kind == KindOffline:
		if resolved {
			body.WriteString("The station is reporting again.\n")
		} else if d.OfflineMinutes != nil {
			fmt.Fprintf(&body, "No data has been received from this station for %d minutes.\n", *d.OfflineMinutes)
		}
		if d.LastSeenAt.Valid {
			fmt.Fprintf(&body, "Last uplink: %s.\n", formatTime(d.LastSeenAt.Time))
		}
	case reading != nil && d.Comparison != nil && d.Threshold != nil:
		metric := d.MetricType.MetricType
		label := metricTexts[metric].label
		if resolved {
			fmt.Fprintf(&body, "%s is back to %s (alert threshold: %s %s).\n",
				label, formatValue(metric, reading.Value), *d.Comparison, formatThreshold(metric, *d.Threshold))
		} else {
			fmt.Fprintf(&body, "%s is %s, %s the alert threshold of %s.\n",
				label, formatValue(metric, reading.Value), *d.Comparison, formatThreshold(metric, *d.Threshold))
		}
		fmt.Fprintf(&body, "Measured at %s.\n", formatTime(reading.Time))
	}

	if appBaseURL != "" {
		base := strings.TrimRight(appBaseURL, "/")
		fmt.Fprintf(&body, "\nStation: %s/station/%s\n", base, d.StationID)
		fmt.Fprintf(&body, "Change this alert or where it is sent: %s/orchard/%s\n", base, d.OrchardID)
	}

	return Message{Subject: subject, Body: body.String()}
}
