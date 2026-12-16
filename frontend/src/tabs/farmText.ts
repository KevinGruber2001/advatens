// The sentences the tabs share, so the same state reads the same everywhere.
// They use the global `t`: a component that shows them calls useFormat() or
// useLocale(), which re-renders it when the language changes.
import { plural, t } from "@lingui/core/macro"
import { WEEK_DAYS, byFrost, byWater, firstFrostNight, type OrchardState, type StationWater } from "@/hooks/useFarm"
import type { Format } from "@/lib/format"
import { DAY_MS, STEADY_DEGREES_PER_HOUR, type FrostState, type Night, type RainOutlook } from "@/lib/insights"

// --- Water -------------------------------------------------------------------

/** How long the soil lasts, in the words a farmer would use. */
export function timeLeft(daysLeft: number | undefined): string | undefined {
  if (daysLeft === undefined) return undefined
  if (daysLeft === 0) return t`Below your limit`
  if (daysLeft < 1) return t`Water today`
  if (daysLeft < WEEK_DAYS) return plural(Math.round(daysLeft), { one: "# day left", other: "# days left" })
  if (daysLeft < 11) return t`About a week`
  if (daysLeft < 18) return t`About 2 weeks`
  return t`More than 2 weeks`
}

/** Where a station's soil moisture is heading, in a few words. */
export function trend({ moisture, fallingPerDay, rising }: StationWater, format: Format): string {
  if (moisture === undefined) return t`No readings yet`
  if (fallingPerDay !== undefined) {
    const rate = format.percent(fallingPerDay)
    return t`-${rate} per day`
  }
  return rising ? t`Rising` : t`Steady`
}

/** The headline for something that needs water: `name` is an orchard or a station. */
export function needsWater(name: string, daysLeft: number, format: Format): string {
  if (daysLeft === 0) return t`${name} is below your limit`
  if (daysLeft < 1) return t`${name} needs water today`
  const weekday = format.weekdayLong(Date.now() + daysLeft * DAY_MS)
  return t`${name} needs water by ${weekday}`
}

/** One line for an orchard in a list: which of its stations is the driest. */
export function driestStation(state: OrchardState): string {
  const name = state.driest?.station.name
  return name === undefined ? waterEmpty(state) : t`Driest: ${name}`
}

/** Why an orchard has nothing to say about water. */
export function waterEmpty({ water }: OrchardState): string {
  return water.length === 0 ? t`This orchard has no stations yet.` : t`No soil moisture readings yet`
}

/** The headline of the Water tab: the orchard that needs water first. */
export function farmWater(farm: OrchardState[], format: Format): string {
  const first = [...farm].sort(byWater)[0]
  const days = first?.driest?.daysLeft
  if (!first?.driest) return t`No soil moisture readings yet`
  if (days === undefined || days >= WEEK_DAYS) return t`Nothing needs water this week`
  return needsWater(first.orchard.name, days, format)
}

/** The forecast rain in a few words, if there is any. */
export function rainBrief(rain: RainOutlook, format: Format): string | undefined {
  if (rain.total === 0 || rain.from === undefined) return undefined
  const amount = format.number(rain.total, 0)
  const from = format.weekdayTime(rain.from)
  return t`${amount} mm from ${from}`
}

// --- Frost -------------------------------------------------------------------

export function frostBadge(state: FrostState): string {
  if (state === "start") return t`Start now`
  if (state === "ready") return t`Get ready`
  if (state === "safe") return t`Safe for now`
  return t`No data`
}

export function frostTrend(perHour: number | undefined, format: Format): string | undefined {
  if (perHour === undefined) return undefined
  const rate = format.number(Math.abs(perHour), 1)
  if (perHour <= -STEADY_DEGREES_PER_HOUR) return t`Falling ${rate}° an hour`
  if (perHour >= STEADY_DEGREES_PER_HOUR) return t`Rising ${rate}° an hour`
  return t`Steady`
}

/** What the sensors say about an orchard right now, in a line. */
export function frostDetail({ orchard, frost, points }: OrchardState, format: Format): string {
  const station = frost.station
  const start = format.temperature(points.start)
  if (!orchard.stations?.length) return t`This orchard has no stations yet.`
  if (frost.state === "unknown" || station === undefined) return t`No station has reported in the last two hours.`
  if (frost.state === "start") return t`At your start point of ${start} · Coldest at ${station}`
  if (frost.reachesAt !== undefined) {
    const time = format.time(frost.reachesAt)
    return t`Reaches ${start} around ${time} · Coldest at ${station}`
  }
  if (frost.state === "ready") return t`Close to your start point of ${start} · Coldest at ${station}`
  return t`Start point ${start} · Coldest at ${station}`
}

/** What the forecast says about an orchard's night, under what its sensors say. */
export function frostForecast({ nights }: OrchardState, format: Format): string {
  const tonight = nights[0]
  if (!tonight) return t`No forecast for this orchard yet.`
  const low = format.temperature(tonight.low)
  const lowAt = format.time(tonight.lowAt)
  if (!tonight.frost) return t`Forecast: no colder than ${low} tonight.`
  const from = format.time(tonight.frost.from)
  return t`Forecast: down to ${low} around ${lowAt}, at your start point from about ${from}.`
}

/** The headline of the Frost tab: the orchard closest to frost right now. */
export function farmFrost(farm: OrchardState[]): string {
  const first = [...farm].sort(byFrost)[0]
  const name = first?.orchard.name
  if (first?.frost.state === "start") return t`Start the water at ${name}`
  if (first?.frost.state === "ready") return t`Get ready at ${name}`
  if (first?.frost.state === "safe") return t`No frost right now`
  return t`No current temperature`
}

// --- Frost, as forecast ------------------------------------------------------

/** What a night is called: the first is tonight, the others carry the day they start on. */
export function nightName(night: Night, index: number, format: Format): string {
  if (index === 0) return t`Tonight`
  const weekday = format.weekdayLong(night.start)
  return t`${weekday} night`
}

export function frostForecastBadge(state: OrchardState, format: Format): string {
  const first = firstFrostNight(state)
  if (!first) return t`No frost`
  return first.index === 0 ? t`Frost tonight` : nightName(first.night, first.index, format)
}

/** An orchard's first frost night in a line. */
export function frostNightDetail(state: OrchardState, format: Format): string {
  const start = format.temperature(state.points.start)
  const first = firstFrostNight(state)
  if (state.nights.length === 0) return t`No forecast for this orchard yet.`
  if (!first?.night.frost) return t`Stays above your start point of ${start}`
  const from = format.time(first.night.frost.from)
  const until = format.time(first.night.frost.until)
  const lowAt = format.time(first.night.lowAt)
  if (first.index === 0) return t`${start} from ${from} to ${until} · coldest ${lowAt}`
  const night = nightName(first.night, first.index, format)
  return t`${night}: ${start} from ${from} to ${until} · coldest ${lowAt}`
}

// --- An orchard in a few words, for cards ------------------------------------

export function waterShort({ driest }: OrchardState, format: Format): string {
  if (!driest) return t`No readings yet`
  return timeLeft(driest.daysLeft) ?? format.percent(driest.moisture ?? 0)
}

export function forecastShort({ nights }: OrchardState, format: Format): string {
  const tonight = nights[0]
  if (!tonight) return t`No forecast yet`
  if (tonight.frost) {
    const from = format.time(tonight.frost.from)
    return t`Frost from ${from}`
  }
  const low = format.temperature(tonight.low)
  return t`Forecast low ${low}`
}
