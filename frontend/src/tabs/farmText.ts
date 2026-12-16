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

export function stationTrend({ moisture, fallingPerDay, rising }: StationWater, format: Format): string {
  if (moisture === undefined) return t`No readings yet`
  const now = format.percent(moisture)
  if (fallingPerDay !== undefined) {
    return plural(fallingPerDay, {
      one: `${now} and falling # point a day`,
      other: `${now} and falling # points a day`,
    })
  }
  return rising ? t`${now} and rising` : t`${now} and steady`
}

/** The headline for something that needs water: `name` is an orchard or a station. */
export function needsWater(name: string, daysLeft: number, format: Format): string {
  if (daysLeft === 0) return t`${name} is below your limit`
  if (daysLeft < 1) return t`${name} needs water today`
  const weekday = format.weekdayLong(Date.now() + daysLeft * DAY_MS)
  return t`${name} needs water by ${weekday}`
}

/** The one thing to know about one orchard's water: its driest station. */
export function orchardWater(
  { water, driest: first, limit }: OrchardState,
  format: Format
): { headline: string; body: string } {
  if (water.length === 0) {
    return { headline: t`No stations yet`, body: t`Add a station in Settings to see when this orchard needs water.` }
  }
  if (first?.moisture === undefined) {
    return { headline: t`No soil moisture readings yet`, body: t`They appear here as soon as a station reports.` }
  }
  const name = first.station.name
  const moisture = format.percent(first.moisture)
  if (limit === undefined) {
    return {
      headline: t`${name} is the driest at ${moisture}`,
      body: t`Add a soil moisture alert in Settings. Its threshold becomes your limit here.`,
    }
  }
  const limitText = format.percent(limit)
  if (first.daysLeft === 0) {
    return { headline: needsWater(name, 0, format), body: t`Soil moisture is at ${moisture}. Your limit is ${limitText}.` }
  }
  if (first.daysLeft !== undefined && first.daysLeft < WEEK_DAYS) {
    return {
      headline: needsWater(name, first.daysLeft, format),
      body: plural(first.fallingPerDay ?? 1, {
        one: `Soil moisture is at ${moisture} and falling about # point a day. Your limit is ${limitText}.`,
        other: `Soil moisture is at ${moisture} and falling about # points a day. Your limit is ${limitText}.`,
      }),
    }
  }
  return {
    headline: t`Nothing needs water this week`,
    body: t`${name} is the driest at ${moisture}. Your limit is ${limitText}.`,
  }
}

/** One line for an orchard in a list: which of its stations is the driest. */
export function driestStation({ water, driest }: OrchardState): string {
  if (water.length === 0) return t`This orchard has no stations yet.`
  if (!driest) return t`No soil moisture readings yet`
  const name = driest.station.name
  return t`Driest: ${name}`
}

/** The headline of the Water tab: the orchard that needs water first. */
export function farmWater(farm: OrchardState[], format: Format): string {
  const first = [...farm].sort(byWater)[0]
  const days = first?.driest?.daysLeft
  if (!first?.driest) return t`No soil moisture readings yet`
  if (days === undefined || days >= WEEK_DAYS) return t`Nothing needs water this week`
  return needsWater(first.orchard.name, days, format)
}

export function rainSentence(rain: RainOutlook, format: Format): string {
  if (rain.total === 0 || rain.from === undefined) return t`No rain is forecast for the next three days.`
  const amount = format.number(rain.total, 0)
  const from = format.weekdayTime(rain.from)
  return t`${amount} mm of rain is forecast from ${from}.`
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

/** What the sensors say about an orchard right now, in one or two sentences. */
export function frostDetail({ orchard, frost, points }: OrchardState, format: Format): string {
  const station = frost.station
  const start = format.temperature(points.start)
  if (!orchard.stations?.length) return t`This orchard has no stations yet.`
  if (frost.state === "unknown" || station === undefined) return t`No station has reported in the last two hours.`
  if (frost.state === "start") return t`At your start point of ${start}. Coldest at ${station}.`
  if (frost.reachesAt !== undefined) {
    const time = format.time(frost.reachesAt)
    return t`At this pace it reaches your start point of ${start} around ${time}. Coldest at ${station}.`
  }
  if (frost.state === "ready") return t`Close to your start point of ${start}. Coldest at ${station}.`
  return t`Your start point is ${start}. Coldest at ${station}.`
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

/** The headline of the frost forecast: the first night with frost, and how many orchards it reaches. */
export function farmFrostForecast(farm: OrchardState[], format: Format): string {
  const firsts = farm.flatMap((state) => {
    const first = firstFrostNight(state)
    return first ? [{ ...first, name: state.orchard.name }] : []
  })
  if (firsts.length === 0) return t`No frost in the coming nights`
  const index = Math.min(...firsts.map((f) => f.index))
  const reached = firsts.filter((f) => f.index === index)
  const night = nightName(reached[0].night, index, format)
  const name = reached[0].name
  return plural(reached.length, { one: `${night}: frost at ${name}`, other: `${night}: frost at # orchards` })
}

export function frostForecastBadge(state: OrchardState, format: Format): string {
  const first = firstFrostNight(state)
  if (!first) return t`No frost`
  return first.index === 0 ? t`Frost tonight` : nightName(first.night, first.index, format)
}

/** An orchard's first frost night in a sentence. */
export function frostNightDetail(state: OrchardState, format: Format): string {
  const start = format.temperature(state.points.start)
  const first = firstFrostNight(state)
  if (state.nights.length === 0) return t`No forecast for this orchard yet.`
  if (!first?.night.frost) return t`The forecast stays above your start point of ${start}.`
  const from = format.time(first.night.frost.from)
  const until = format.time(first.night.frost.until)
  const lowAt = format.time(first.night.lowAt)
  const night = nightName(first.night, first.index, format)
  return t`${night}: at your start point of ${start} from about ${from} until about ${until}, coldest around ${lowAt}.`
}

/** The headline of the Outlook tab: the first thing the coming days bring. */
export function outlookHeadline(farm: OrchardState[], rain: RainOutlook, format: Format): string {
  if (farm.some(firstFrostNight)) return farmFrostForecast(farm, format)
  const water = [...farm].sort(byWater)[0]
  const days = water?.driest?.daysLeft
  if (days !== undefined && days < WEEK_DAYS) return needsWater(water.orchard.name, days, format)
  if (rain.from !== undefined) {
    const from = format.weekdayTime(rain.from)
    return t`Rain from ${from}`
  }
  return t`Nothing is coming up`
}

// --- An orchard in a few words, for cards ------------------------------------

export function waterShort({ driest }: OrchardState, format: Format): string {
  if (!driest) return t`No readings yet`
  return timeLeft(driest.daysLeft) ?? stationTrend(driest, format)
}

export function frostShort({ frost }: OrchardState, format: Format): string {
  const badge = frostBadge(frost.state)
  return frost.temperature === undefined ? badge : `${format.temperature(frost.temperature)} · ${badge}`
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
