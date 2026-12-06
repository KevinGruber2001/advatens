package i18n

import (
	"regexp"
	"slices"
	"testing"
)

func TestPrinter(t *testing.T) {
	const text = "No data has been received from this station for %d minutes."
	for locale, want := range map[string]string{
		"en": "No data has been received from this station for 90 minutes.",
		"de": "Von dieser Station sind seit 90 Minuten keine Daten angekommen.",
		"it": "Da 90 minuti non arrivano dati da questa stazione.",
		// No language stored, or one the texts are not written in.
		"":   "No data has been received from this station for 90 minutes.",
		"fr": "No data has been received from this station for 90 minutes.",
	} {
		if got := Printer(locale).Sprintf(text, 90); got != want {
			t.Errorf("%q: got %q, want %q", locale, got, want)
		}
	}

	// A text without a translation comes out as written.
	if got := Printer("de").Sprintf("Not translated: %s", "x"); got != "Not translated: x" {
		t.Errorf("untranslated text: got %q", got)
	}
}

// A translation has to take the same values, in the same order, as the
// English it stands for.
func TestTranslationsKeepTheValues(t *testing.T) {
	verbs := regexp.MustCompile(`%[a-z]`)
	seen := map[string]bool{}
	for _, tr := range translations {
		if seen[tr.en] {
			t.Errorf("%q is listed twice", tr.en)
		}
		seen[tr.en] = true

		want := verbs.FindAllString(tr.en, -1)
		for _, translated := range []string{tr.de, tr.it} {
			if translated == "" {
				t.Errorf("%q has an empty translation", tr.en)
			}
			if got := verbs.FindAllString(translated, -1); !slices.Equal(got, want) {
				t.Errorf("%q takes %v, its translation %q takes %v", tr.en, want, translated, got)
			}
		}
	}
}
