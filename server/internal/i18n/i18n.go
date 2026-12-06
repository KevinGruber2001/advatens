// Package i18n writes the server's own texts, the emails, in the reader's
// language. English is written in the code, as the format string of
// Printer(locale).Sprintf; translations.go holds the same strings in the
// other languages. A string without a translation comes out in English.
//
// The app's screens are translated in the frontend (frontend/src/locales);
// keep the vocabulary of the two in step.
package i18n

import (
	"golang.org/x/text/language"
	"golang.org/x/text/message"
	"golang.org/x/text/message/catalog"
)

// The languages the texts are written in, by the name the app reports them
// under. Keep in step with LOCALES in frontend/src/lib/i18n.ts.
var languages = map[string]language.Tag{
	"en": language.English,
	"de": language.German,
	"it": language.Italian,
}

var texts = newCatalog()

func newCatalog() catalog.Catalog {
	b := catalog.NewBuilder(catalog.Fallback(language.English))
	for _, t := range translations {
		// Registering cannot fail for plain strings.
		_ = b.SetString(language.German, t.en, t.de)
		_ = b.SetString(language.Italian, t.en, t.it)
	}
	return b
}

// Supported reports whether locale is one of the languages.
func Supported(locale string) bool {
	_, ok := languages[locale]
	return ok
}

// Printer writes text and numbers the way locale does. An unknown or empty
// locale gets English.
func Printer(locale string) *message.Printer {
	tag, ok := languages[locale]
	if !ok {
		tag = language.English
	}
	return message.NewPrinter(tag, message.Catalog(texts))
}
