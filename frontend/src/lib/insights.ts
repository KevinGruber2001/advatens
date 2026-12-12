// What the readings mean for the two jobs of the app: when to water and when
// frost is near. Plain functions over a station's readings, oldest first.
import type { AlertRule } from "./alerts"

export type Reading = { timestamp: string; value: number }

export const HOUR_MS = 60 * 60 * 1000
export const DAY_MS = 24 * HOUR_MS

/** The readings of the last `hours` before the newest one. */
function recent(readings: Reading[], hours: number): Reading[] {
  const newest = readings.at(-1)
  if (!newest) return []
  const from = Date.parse(newest.timestamp) - hours * HOUR_MS
  return readings.filter((r) => Date.parse(r.timestamp) >= from)
}

/** Change per hour, as the slope of the line that fits the readings best. */
function slopePerHour(readings: Reading[]): number | undefined {
  if (readings.length < 3) return undefined
  const start = Date.parse(readings[0].timestamp)
  const hours = readings.map((r) => (Date.parse(r.timestamp) - start) / HOUR_MS)
  const meanHour = hours.reduce((sum, h) => sum + h, 0) / hours.length
  const meanValue = readings.reduce((sum, r) => sum + r.value, 0) / readings.length
  let covariance = 0
  let variance = 0
  readings.forEach((r, i) => {
    covariance += (hours[i] - meanHour) * (r.value - meanValue)
    variance += (hours[i] - meanHour) ** 2
  })
  return variance === 0 ? undefined : covariance / variance
}

// --- Water -------------------------------------------------------------------

export type MoistureLevel = "dry" | "good" | "wet"

/** The same bands the field picture colours its stations by. */
export function moistureLevel(moisture: number): MoistureLevel {
  if (moisture < 38) return "dry"
  if (moisture < 52) return "good"
  return "wet"
}

const DRYING_WINDOW_HOURS = 48
/** A jump of more than this between two readings is watering or rain: the drying starts over. */
const REWET_POINTS = 4
/** Less change than this per day is called steady. */
const STEADY_POINTS_PER_DAY = 0.5

type WaterStatus = {
  /** The newest soil moisture, in percent. */
  moisture?: number
  /** Whole points the soil loses per day, when it is drying. */
  fallingPerDay?: number
  rising: boolean
  /** Days until the limit is reached at this pace; 0 when at or below it already. */
  daysLeft?: number
}

/** `limit` is the soil moisture the user wants to be warned at, if they set one. */
export function waterStatus(readings: Reading[], limit: number | undefined): WaterStatus {
  const newest = readings.at(-1)
  if (!newest) return { rising: false }

  let drying = recent(readings, DRYING_WINDOW_HOURS)
  for (let i = drying.length - 1; i > 0; i--) {
    if (drying[i].value - drying[i - 1].value > REWET_POINTS) {
      drying = drying.slice(i)
      break
    }
  }
  const perDay = (slopePerHour(drying) ?? 0) * 24
  const falling = perDay <= -STEADY_POINTS_PER_DAY

  let daysLeft: number | undefined
  if (limit !== undefined) {
    if (newest.value <= limit) daysLeft = 0
    else if (falling) daysLeft = (newest.value - limit) / -perDay
  }
  return {
    moisture: newest.value,
    fallingPerDay: falling ? Math.max(1, Math.round(-perDay)) : undefined,
    rising: perDay >= STEADY_POINTS_PER_DAY,
    daysLeft,
  }
}

/** The user's dry-soil limit: the threshold of their soil moisture alert (the highest, if several). */
export function dryLimit(rules: AlertRule[] | undefined): number | undefined {
  const thresholds = belowThresholds(rules, "soil_moisture")
  return thresholds.length ? Math.max(...thresholds) : undefined
}

// --- Frost -------------------------------------------------------------------

/** Freezing, for someone who has no temperature alert to take a start point from. */
const DEFAULT_START_POINT = 0
// Readings are hourly averages stamped with the start of their hour, so the
// newest one is up to an hour old while still being current.
const STALE_MS = 2 * HOUR_MS
const TREND_HOURS = 3
/** How far ahead "it will reach the start point" is worth saying. */
const LOOKAHEAD_HOURS = 3
/** Less change than this per hour is called steady. */
export const STEADY_DEGREES_PER_HOUR = 0.2

export type FrostPoints = {
  /** At or below this temperature the water should run. */
  start: number
  /** At or below this one it is time to get ready; equal to `start` if the user has one alert only. */
  warn: number
}

/** The user's temperature alerts, read as frost points: the lowest is where they start the water. */
export function frostPoints(rules: AlertRule[] | undefined): FrostPoints {
  const thresholds = belowThresholds(rules, "temperature")
  if (!thresholds.length) return { start: DEFAULT_START_POINT, warn: DEFAULT_START_POINT }
  return { start: Math.min(...thresholds), warn: Math.max(...thresholds) }
}

export type FrostState = "start" | "ready" | "safe" | "unknown"

/** At the start point or close to it: the states that want someone's attention now. */
export function frostNear(state: FrostState): boolean {
  return state === "start" || state === "ready"
}

type FrostStatus = {
  state: FrostState
  /** The coldest current reading of the orchard, the station it comes from and the hour it covers. */
  temperature?: number
  station?: string
  since?: string
  /** How fast that station's temperature changes, in degrees per hour. */
  perHour?: number
  /** When the start point is reached at this pace, if that is within the next few hours. */
  reachesAt?: number
}

export function frostStatus(
  stations: { name: string; readings: Reading[] }[],
  points: FrostPoints,
  now: number
): FrostStatus {
  let coldest: { name: string; readings: Reading[]; newest: Reading } | undefined
  for (const station of stations) {
    const newest = station.readings.at(-1)
    if (!newest || now - Date.parse(newest.timestamp) > STALE_MS) continue
    if (!coldest || newest.value < coldest.newest.value) coldest = { ...station, newest }
  }
  if (!coldest) return { state: "unknown" }

  const temperature = coldest.newest.value
  const perHour = slopePerHour(recent(coldest.readings, TREND_HOURS))
  const status = { temperature, station: coldest.name, since: coldest.newest.timestamp, perHour }
  if (temperature <= points.start) return { ...status, state: "start" }

  const hoursLeft =
    perHour !== undefined && perHour <= -STEADY_DEGREES_PER_HOUR ? (temperature - points.start) / -perHour : undefined
  const reachesAt = hoursLeft !== undefined && hoursLeft <= LOOKAHEAD_HOURS ? now + hoursLeft * HOUR_MS : undefined
  const ready = reachesAt !== undefined || temperature <= points.warn
  return { ...status, reachesAt, state: ready ? "ready" : "safe" }
}

// --- Forecast ----------------------------------------------------------------
// What the public weather forecast adds to the readings: the sensors say what
// is, the forecast what is coming. It covers the next 72 hours, hour by hour.

export type ForecastHour = { time: string; temperature?: number; precipitation?: number }

/** Less rain than this in the whole forecast is not worth mentioning. */
const RAIN_WORTH_SAYING_MM = 1
/** An hour with at least this much is when the rain starts. */
const WET_HOUR_MM = 0.2

export type Night = {
  /** Noon of the day the night starts on: a night runs from noon to noon, so its frost is not cut in two at midnight. */
  start: number
  /** The coldest forecast hour of the night, and when it is. */
  low: number
  lowAt: number
  /** The hours at or below the start point, if there are any: the first, the last, and how many. */
  frost?: { from: number; until: number; hours: number }
}

/** A night with less than this left is over: the next one is "tonight". */
const NIGHT_OVER_HOURS = 4
/** A night counts once the forecast reaches 06:00 of its morning: before sunrise is when it is coldest. */
const NIGHT_KNOWN_HOURS = 18

/** The nights the forecast covers, the current or coming one first. */
export function nights(hours: ForecastHour[], points: FrostPoints, now: number): Night[] {
  const list = new Map<number, Night>()
  // The last hour the forecast has for each night.
  const reaches = new Map<number, number>()
  for (const hour of hours) {
    const time = Date.parse(hour.time)
    if (hour.temperature === undefined || time < now - HOUR_MS) continue
    const noon = new Date(time)
    if (noon.getHours() < 12) noon.setDate(noon.getDate() - 1)
    const start = noon.setHours(12, 0, 0, 0)
    let night = list.get(start)
    if (!night) {
      night = { start, low: hour.temperature, lowAt: time }
      list.set(start, night)
    }
    reaches.set(start, time)
    if (hour.temperature < night.low) {
      night.low = hour.temperature
      night.lowAt = time
    }
    if (hour.temperature <= points.start) {
      night.frost ??= { from: time, until: time, hours: 0 }
      night.frost.until = time
      night.frost.hours++
    }
  }
  return [...list.values()]
    .filter(
      (n) =>
        n.start + DAY_MS - now > NIGHT_OVER_HOURS * HOUR_MS &&
        reaches.get(n.start)! >= n.start + NIGHT_KNOWN_HOURS * HOUR_MS
    )
    .sort((a, b) => a.start - b.start)
}

export type RainOutlook = {
  /** Millimetres over the whole forecast; 0 when it is too little to mention. */
  total: number
  /** The first and the last wet hour. */
  from?: number
  until?: number
}

export function rainOutlook(hours: ForecastHour[], now: number): RainOutlook {
  let total = 0
  let from: number | undefined
  let until: number | undefined
  for (const hour of hours) {
    const time = Date.parse(hour.time)
    const rain = hour.precipitation ?? 0
    if (time < now - HOUR_MS) continue
    total += rain
    if (rain >= WET_HOUR_MM) {
      from ??= time
      until = time
    }
  }
  return total >= RAIN_WORTH_SAYING_MM ? { total, from, until } : { total: 0 }
}

function belowThresholds(rules: AlertRule[] | undefined, metric: AlertRule["metric_type"]): number[] {
  return (rules ?? []).flatMap((rule) =>
    rule.enabled && rule.metric_type === metric && rule.comparison === "below" && rule.threshold !== undefined
      ? [rule.threshold]
      : []
  )
}
