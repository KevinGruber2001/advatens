package alerting

import (
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"

	db "server/internal/db/sqlc"
)

func TestRender(t *testing.T) {
	orchardID := uuid.MustParse("f47ac10b-58cc-4372-a567-0e02b2c3d479")
	stationID := uuid.MustParse("a1b2c3d4-1111-4000-a000-000000000001")
	at := time.Date(2026, 12, 5, 4, 15, 0, 0, time.UTC)
	ts := func(t time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: t, Valid: true} }
	below, zero := ComparisonBelow, 0.0

	frost := db.GetAlertEventDetailRow{
		RuleName:    "Frost",
		Kind:        KindThreshold,
		MetricType:  db.NullMetricType{MetricType: db.MetricTypeTemperature, Valid: true},
		Comparison:  &below,
		Threshold:   &zero,
		FiredAt:     ts(at),
		OrchardID:   orchardID,
		OrchardName: "Alpine Orchard",
		StationID:   stationID,
		StationName: "North Slope",
	}

	t.Run("firing threshold alert", func(t *testing.T) {
		msg := render(frost, &Reading{Metric: db.MetricTypeTemperature, Value: -0.44, Time: at}, "https://agrinode.it/")
		if msg.Subject != "[AgriNode] Frost at North Slope" {
			t.Errorf("subject = %q", msg.Subject)
		}
		for _, want := range []string{
			`The alert "Frost" is firing at station North Slope (Alpine Orchard).`,
			"Temperature is -0.4 °C, below the alert threshold of 0 °C.",
			"Measured at 2026-12-05 04:15 UTC.",
			"https://agrinode.it/station/" + stationID.String(),
			"https://agrinode.it/orchard/" + orchardID.String(),
		} {
			if !strings.Contains(msg.Body, want) {
				t.Errorf("body misses %q:\n%s", want, msg.Body)
			}
		}
	})

	t.Run("resolved threshold alert", func(t *testing.T) {
		d := frost
		d.ResolvedAt = ts(at.Add(time.Hour))
		msg := render(d, &Reading{Metric: db.MetricTypeTemperature, Value: 1.26, Time: at.Add(time.Hour)}, "")
		if msg.Subject != "[AgriNode] Resolved: Frost at North Slope" {
			t.Errorf("subject = %q", msg.Subject)
		}
		if want := "Temperature is back to 1.3 °C (alert threshold: below 0 °C)."; !strings.Contains(msg.Body, want) {
			t.Errorf("body misses %q:\n%s", want, msg.Body)
		}
		if strings.Contains(msg.Body, "http") {
			t.Errorf("body has links without an app base URL:\n%s", msg.Body)
		}
	})

	t.Run("battery uses volts with two decimals", func(t *testing.T) {
		d := frost
		limit := 3.7
		d.RuleName = "Battery low"
		d.MetricType = db.NullMetricType{MetricType: db.MetricTypeBatteryLevel, Valid: true}
		d.Threshold = &limit
		msg := render(d, &Reading{Metric: db.MetricTypeBatteryLevel, Value: 3.654, Time: at}, "")
		if want := "Battery voltage is 3.65 V, below the alert threshold of 3.7 V."; !strings.Contains(msg.Body, want) {
			t.Errorf("body misses %q:\n%s", want, msg.Body)
		}
	})

	t.Run("offline alert", func(t *testing.T) {
		minutes := int32(60)
		d := db.GetAlertEventDetailRow{
			RuleName:       "Station offline",
			Kind:           KindOffline,
			OfflineMinutes: &minutes,
			FiredAt:        ts(at.Add(time.Hour)),
			LastSeenAt:     ts(at),
			OrchardName:    "Alpine Orchard",
			StationName:    "North Slope",
		}
		msg := render(d, nil, "")
		for _, want := range []string{
			"No data has been received from this station for 60 minutes.",
			"Last uplink: 2026-12-05 04:15 UTC.",
		} {
			if !strings.Contains(msg.Body, want) {
				t.Errorf("body misses %q:\n%s", want, msg.Body)
			}
		}

		d.ResolvedAt = ts(at.Add(2 * time.Hour))
		if msg := render(d, nil, ""); !strings.Contains(msg.Body, "The station is reporting again.") {
			t.Errorf("resolved offline body:\n%s", msg.Body)
		}
	})

	t.Run("in the language of the rule's owner", func(t *testing.T) {
		offlineFor := int32(90)
		offline := db.GetAlertEventDetailRow{
			RuleName:       "Station offline",
			Kind:           KindOffline,
			OfflineMinutes: &offlineFor,
			OrchardName:    "Alpine Orchard",
			StationName:    "North Slope",
		}
		reading := &Reading{Metric: db.MetricTypeTemperature, Value: -0.44, Time: at}

		for locale, want := range map[string]struct {
			subject string
			body    []string
			offline string
		}{
			"de": {
				"[AgriNode] Frost an Station North Slope",
				[]string{
					"Der Alarm „Frost“ ist an der Station North Slope (Alpine Orchard) aktiv.",
					"Temperatur: -0,4 °C, unter dem Grenzwert von 0 °C.",
					"Gemessen am 2026-12-05 04:15 UTC.",
					"Station: https://agrinode.it/station/" + stationID.String(),
					"Diesen Alarm oder seine Zustellung ändern: https://agrinode.it/orchard/" + orchardID.String(),
				},
				"Von dieser Station sind seit 90 Minuten keine Daten angekommen.",
			},
			"it": {
				"[AgriNode] Frost alla stazione North Slope",
				[]string{
					"L'avviso «Frost» è attivo alla stazione North Slope (Alpine Orchard).",
					"Temperatura: -0,4 °C, sotto la soglia di 0 °C.",
					"Misurato il 2026-12-05 04:15 UTC.",
					"Stazione: https://agrinode.it/station/" + stationID.String(),
				},
				"Da 90 minuti non arrivano dati da questa stazione.",
			},
			// A language the mails are not written in falls back to English.
			"fr": {
				"[AgriNode] Frost at North Slope",
				[]string{"Temperature is -0.4 °C, below the alert threshold of 0 °C."},
				"No data has been received from this station for 90 minutes.",
			},
		} {
			d := frost
			d.Locale = locale
			msg := render(d, reading, "https://agrinode.it")
			if msg.Subject != want.subject {
				t.Errorf("%s: subject = %q, want %q", locale, msg.Subject, want.subject)
			}
			for _, line := range want.body {
				if !strings.Contains(msg.Body, line) {
					t.Errorf("%s: body misses %q:\n%s", locale, line, msg.Body)
				}
			}

			offline.Locale = locale
			if msg := render(offline, nil, ""); !strings.Contains(msg.Body, want.offline) {
				t.Errorf("%s: offline body misses %q:\n%s", locale, want.offline, msg.Body)
			}
		}
	})

	t.Run("resolved, in German", func(t *testing.T) {
		above, limit := ComparisonAbove, 30.0
		d := frost
		d.Locale = "de"
		d.RuleName = "Hitze"
		d.Comparison = &above
		d.Threshold = &limit
		d.ResolvedAt = ts(at.Add(time.Hour))
		msg := render(d, &Reading{Metric: db.MetricTypeTemperature, Value: 28.96, Time: at.Add(time.Hour)}, "")
		if msg.Subject != "[AgriNode] Behoben: Hitze an Station North Slope" {
			t.Errorf("subject = %q", msg.Subject)
		}
		for _, want := range []string{
			"Der Alarm „Hitze“ an der Station North Slope (Alpine Orchard) ist behoben.",
			"Temperatur: wieder 29,0 °C (Grenzwert: über 30 °C).",
		} {
			if !strings.Contains(msg.Body, want) {
				t.Errorf("body misses %q:\n%s", want, msg.Body)
			}
		}
	})
}

func TestTestMessage(t *testing.T) {
	for locale, want := range map[string]string{
		"":   "[AgriNode] Test notification",
		"en": "[AgriNode] Test notification",
		"de": "[AgriNode] Testbenachrichtigung",
		"it": "[AgriNode] Notifica di prova",
	} {
		msg := testMessage(locale)
		if msg.Subject != want {
			t.Errorf("%q: subject = %q, want %q", locale, msg.Subject, want)
		}
		if !strings.HasSuffix(msg.Body, ".\n") || strings.Count(msg.Body, "\n\n") != 1 {
			t.Errorf("%q: body is not two paragraphs:\n%s", locale, msg.Body)
		}
	}
}
