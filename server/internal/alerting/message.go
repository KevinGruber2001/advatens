package alerting

import (
	"fmt"
	"math"
	"strings"
	"time"

	"golang.org/x/text/message"
	"golang.org/x/text/number"

	db "server/internal/db/sqlc"
	"server/internal/i18n"
)

// Message is one notification, ready to send.
type Message struct {
	Subject string
	Body    string
}

// label is the English name; it is translated when a message is written.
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

// formatValue writes a reading with its unit, the way the reader's language
// writes numbers: "-0.4 °C", or "-0,4 °C" in German and Italian.
func formatValue(p *message.Printer, metric db.MetricType, v float64) string {
	mt := metricTexts[metric]
	scale := math.Pow10(mt.decimals)
	v = math.Round(v*scale) / scale
	// A small negative reading rounds to "-0.0"; show it as plain zero.
	if v == 0 {
		v = 0
	}
	return p.Sprint(number.Decimal(v, number.Scale(mt.decimals))) + mt.unit
}

func formatThreshold(p *message.Printer, metric db.MetricType, v float64) string {
	return p.Sprint(number.Decimal(v, number.MaxFractionDigits(6))) + metricTexts[metric].unit
}

func formatTime(t time.Time) string {
	return t.UTC().Format("2006-01-02 15:04") + " UTC"
}

// render writes the message for an incident that just fired or resolved, in
// the language of the rule's owner. reading is the measurement that caused
// the change; nil for offline incidents.
func render(d db.GetAlertEventDetailRow, reading *Reading, appBaseURL string) Message {
	p := i18n.Printer(d.Locale)
	resolved := d.ResolvedAt.Valid

	var body strings.Builder
	line := func(text string) { body.WriteString(text + "\n") }

	var subject string
	if resolved {
		subject = p.Sprintf("[AgriNode] Resolved: %s at %s", d.RuleName, d.StationName)
		line(p.Sprintf(`The alert "%s" at station %s (%s) has resolved.`, d.RuleName, d.StationName, d.OrchardName))
	} else {
		subject = p.Sprintf("[AgriNode] %s at %s", d.RuleName, d.StationName)
		line(p.Sprintf(`The alert "%s" is firing at station %s (%s).`, d.RuleName, d.StationName, d.OrchardName))
	}
	line("")

	switch {
	case d.Kind == KindOffline:
		if resolved {
			line(p.Sprintf("The station is reporting again."))
		} else if d.OfflineMinutes != nil {
			line(p.Sprintf("No data has been received from this station for %d minutes.", *d.OfflineMinutes))
		}
		if d.LastSeenAt.Valid {
			line(p.Sprintf("Last uplink: %s.", formatTime(d.LastSeenAt.Time)))
		}
	case reading != nil && d.Comparison != nil && d.Threshold != nil:
		metric := d.MetricType.MetricType
		label := p.Sprintf(metricTexts[metric].label)
		value := formatValue(p, metric, reading.Value)
		threshold := formatThreshold(p, metric, *d.Threshold)
		below := *d.Comparison == ComparisonBelow
		// One whole sentence per case, so each can be translated as one.
		switch {
		case resolved && below:
			line(p.Sprintf("%s is back to %s (alert threshold: below %s).", label, value, threshold))
		case resolved:
			line(p.Sprintf("%s is back to %s (alert threshold: above %s).", label, value, threshold))
		case below:
			line(p.Sprintf("%s is %s, below the alert threshold of %s.", label, value, threshold))
		default:
			line(p.Sprintf("%s is %s, above the alert threshold of %s.", label, value, threshold))
		}
		line(p.Sprintf("Measured at %s.", formatTime(reading.Time)))
	}

	if appBaseURL != "" {
		base := strings.TrimRight(appBaseURL, "/")
		line("")
		line(p.Sprintf("Station: %s", fmt.Sprintf("%s/station/%s", base, d.StationID)))
		line(p.Sprintf("Change this alert or where it is sent: %s", fmt.Sprintf("%s/orchard/%s", base, d.OrchardID)))
	}

	return Message{Subject: subject, Body: body.String()}
}
