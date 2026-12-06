import { i18n } from "@lingui/core"
import { useLingui } from "@lingui/react"

// Each language under its own name, so it can be found by someone who does
// not read the current one. Keep in step with `locales` in lingui.config.ts.
export const LOCALES = {
  en: "English",
  de: "Deutsch",
  it: "Italiano",
} as const

export type Locale = keyof typeof LOCALES

const FALLBACK_LOCALE: Locale = "en"
const STORAGE_KEY = "agrinode-locale"

function isLocale(value: string | null | undefined): value is Locale {
  return !!value && value in LOCALES
}

/** The language to start in: the one chosen before, else the browser's, else English. */
export function detectLocale(): Locale {
  const saved = localStorage.getItem(STORAGE_KEY)
  if (isLocale(saved)) return saved

  for (const tag of navigator.languages) {
    // "de-AT" and "it-IT" are served by "de" and "it".
    const language = tag.split("-")[0].toLowerCase()
    if (isLocale(language)) return language
  }
  return FALLBACK_LOCALE
}

/**
 * The current language. Calling it re-renders the component when the language
 * changes: needed where the text comes from helpers (the global `t`,
 * describeCondition, ...) rather than from <Trans> or the `t` of useLingui.
 */
export function useLocale(): Locale {
  return useLingui().i18n.locale as Locale
}

/** Loads a language's catalog and switches the app to it. */
export async function activateLocale(locale: Locale) {
  const { messages } = await import(`../locales/${locale}.po`)
  i18n.load(locale, messages)
  i18n.activate(locale)
  document.documentElement.lang = locale
}

/** Switches the language and remembers the choice on this device. */
export async function chooseLocale(locale: Locale) {
  await activateLocale(locale)
  localStorage.setItem(STORAGE_KEY, locale)
}
