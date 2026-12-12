import { useMemo } from "react"
import { useLingui } from "@lingui/react"

type DateInput = Date | number | string

function formatters(locale: string) {
  const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" })
  const day = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" })
  const dateTime = new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short" })
  const weekdayLong = new Intl.DateTimeFormat(locale, { weekday: "long" })
  const longDate = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long" })
  const weekdayTime = new Intl.DateTimeFormat(locale, { weekday: "short", hour: "2-digit", minute: "2-digit" })
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 })
  const temperature = new Intl.NumberFormat(locale, {
    style: "unit",
    unit: "celsius",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })

  return {
    /** "14:30" */
    time: (value: DateInput) => time.format(new Date(value)),
    /** "5 Mar" */
    day: (value: DateInput) => day.format(new Date(value)),
    /** "5 Mar, 14:30" */
    dateTime: (value: DateInput) => dateTime.format(new Date(value)),
    /** "Mon" */
    weekday: (value: DateInput) => weekday.format(new Date(value)),
    /** "Monday" */
    weekdayLong: (value: DateInput) => weekdayLong.format(new Date(value)),
    /** "Mon 14:30" */
    weekdayTime: (value: DateInput) => weekdayTime.format(new Date(value)),
    /** "Monday 5 March" */
    longDate: (value: DateInput) => longDate.format(new Date(value)),
    /** A number with a fixed count of decimals: 3.5 -> "3.5", or "3,5" in German and Italian. */
    number: (value: number, decimals = 0) =>
      value.toLocaleString(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }),
    /** A temperature with one decimal and its unit: "3.5°C", or "3,5 °C" in German and Italian. */
    // Rounded first, so a reading just below zero is "0.0" and not "-0.0".
    temperature: (value: number) => temperature.format(Math.round(value * 10) / 10 || 0),
    /** 0 to 100 as a whole percentage: 80 -> "80%", or "80 %" in German. */
    percent: (value: number) => percent.format(value / 100),
  }
}

/**
 * Dates and numbers written the way the app's language writes them, rather
 * than the browser's, so they match the text around them. Re-renders the
 * component when the language changes.
 */
export type Format = ReturnType<typeof formatters>

export function useFormat() {
  const { i18n } = useLingui()
  const locale = i18n.locale
  return useMemo(() => formatters(locale), [locale])
}
