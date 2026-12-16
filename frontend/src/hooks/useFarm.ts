import { useState } from "react"
import { useOutletContext } from "react-router"
import { useQueries } from "@tanstack/react-query"
import type z from "zod"
import type { schemas } from "generated.api"
import { useApiClient } from "./useApiClient"
import { alertEventsQuery, alertRulesQuery } from "./useAlerts"
import { forecastQuery } from "./useForecast"
import { METRICS_FRESH_MS, metricsQuery } from "./useMetrics"
import {
  HOUR_MS,
  dryLimit,
  frostNear,
  frostPoints,
  frostStatus,
  nights,
  rainOutlook,
  waterStatus,
  type FrostState,
  type Night,
} from "@/lib/insights"

export type Orchard = z.infer<typeof schemas.Orchard>

const WINDOW_HOURS = 48
/** One colour per orchard, the same in every chart. */
const COLORS = ["var(--chart-1)", "var(--chart-4)", "var(--chart-3)", "var(--chart-5)", "var(--chart-2)"]

/**
 * The state of the whole farm, orchard by orchard: what the sensors say now
 * (water, frost), what the forecast says is coming, and which alerts are
 * firing. The layout computes it once and hands it to the tab bar and every
 * tab, so they cannot disagree.
 */
export function useFarm(orchards: Orchard[]) {
  const apiClient = useApiClient()
  // Where the readings start: 48 hours ago, on the hour. Fixed while the app is open, so there is one request per station and metric.
  const [since] = useState(() => {
    const date = new Date(Date.now() - WINDOW_HOURS * HOUR_MS)
    date.setMinutes(0, 0, 0)
    return date.toISOString()
  })
  const stations = orchards.flatMap((o) => o.stations ?? [])

  const readings = (metricType: "temperature" | "soil_moisture") =>
    stations.map((s) => ({ ...metricsQuery(apiClient, s.id, metricType, since), refetchInterval: METRICS_FRESH_MS }))
  const moisture = useQueries({ queries: readings("soil_moisture") })
  const temperature = useQueries({ queries: readings("temperature") })
  const rules = useQueries({ queries: orchards.map((o) => alertRulesQuery(apiClient, o.id)) })
  const events = useQueries({ queries: orchards.map((o) => alertEventsQuery(apiClient, o.id)) })
  const forecasts = useQueries({ queries: orchards.map((o) => forecastQuery(apiClient, o.id)) })
  const now = Date.now()

  let next = 0
  const farm = orchards.map((orchard, i) => {
    const own = (orchard.stations ?? []).map((station) => {
      const index = next++
      return { station, moisture: moisture[index], temperature: temperature[index] }
    })
    const limit = dryLimit(rules[i].data)
    const points = frostPoints(rules[i].data)
    const hours = forecasts[i].data?.hours ?? []
    // When each station needs water, the most urgent first.
    const water = own
      .map((s) => ({ station: s.station, readings: s.moisture.data ?? [], ...waterStatus(s.moisture.data ?? [], limit) }))
      .sort(
        (a, b) =>
          (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity) || (a.moisture ?? Infinity) - (b.moisture ?? Infinity)
      )

    return {
      orchard,
      color: COLORS[i % COLORS.length],
      // The forecast and the alerts may lag or fail without holding back the readings.
      isPending: rules[i].isPending || own.some((s) => s.moisture.isPending || s.temperature.isPending),
      /** When the newest temperature readings were fetched. */
      updatedAt: Math.max(0, ...own.map((s) => s.temperature.dataUpdatedAt)),

      /** The soil moisture the user's own alert warns at, if they have one. */
      limit,
      water,
      /** The station that speaks for the orchard: the one that needs water first. */
      driest: water[0]?.moisture === undefined ? undefined : water[0],

      /** The user's start point, and how close the coldest station is to it right now. */
      points,
      frost: frostStatus(
        own.map((s) => ({ name: s.station.name, readings: s.temperature.data ?? [] })),
        points,
        now
      ),
      /** Every station's newest temperature. */
      temperatures: own.map((s) => ({ station: s.station, reading: s.temperature.data?.at(-1) })),

      /** The forecast, hour by hour, and what it says about the coming nights and the rain. */
      forecast: hours,
      forecastPending: forecasts[i].isPending,
      forecastSource: forecasts[i].data?.source,
      nights: nights(hours, points, now),
      rain: rainOutlook(hours, now),

      firing: events[i].data?.filter((e) => !e.resolved_at) ?? [],
    }
  })
  return { farm, since }
}

export type FarmContext = ReturnType<typeof useFarm>
export type OrchardState = FarmContext["farm"][number]
export type StationWater = OrchardState["water"][number]

/** What the layout hands to every tab, once the orchards have loaded and there is at least one. */
export const useFarmContext = () => useOutletContext<FarmContext>()

// --- Reading the farm --------------------------------------------------------
// How the orchards are ranked, and what counts as soon. The tab bar's dots,
// the headlines and the lists all go through these.

/** Water needed within this many days is worth pointing out. */
export const WATER_SOON_DAYS = 3
/** Past this, when an orchard needs water is too far off to name a day. */
export const WEEK_DAYS = 7

const FROST_ORDER: FrostState[] = ["start", "ready", "safe", "unknown"]

/** The orchard closest to frost right now first. */
export function byFrost(a: OrchardState, b: OrchardState): number {
  return (
    FROST_ORDER.indexOf(a.frost.state) - FROST_ORDER.indexOf(b.frost.state) ||
    (a.frost.temperature ?? Infinity) - (b.frost.temperature ?? Infinity)
  )
}

/** The orchard that needs water first. */
export function byWater(a: OrchardState, b: OrchardState): number {
  return (
    (a.driest?.daysLeft ?? Infinity) - (b.driest?.daysLeft ?? Infinity) ||
    (a.driest?.moisture ?? Infinity) - (b.driest?.moisture ?? Infinity)
  )
}

/** The first night the forecast brings frost to an orchard. */
export function firstFrostNight({ nights }: OrchardState): { night: Night; index: number } | undefined {
  const index = nights.findIndex((n) => n.frost)
  return index < 0 ? undefined : { night: nights[index], index }
}

/** The orchard with the earliest forecast frost first, then the coldest. */
export function byFrostForecast(a: OrchardState, b: OrchardState): number {
  const coldest = (state: OrchardState) => Math.min(Infinity, ...state.nights.map((n) => n.low))
  return (
    (firstFrostNight(a)?.night.frost?.from ?? Infinity) - (firstFrostNight(b)?.night.frost?.from ?? Infinity) ||
    coldest(a) - coldest(b)
  )
}

export const frostIsNear = (farm: OrchardState[]) => farm.some((f) => frostNear(f.frost.state))
export const waterIsSoon = (state: OrchardState) => (state.driest?.daysLeft ?? Infinity) <= WATER_SOON_DAYS

/** The orchards lie close enough to share their rain: it is drawn and said once, from the first that has a forecast. */
export function farmWeather(farm: OrchardState[]): OrchardState | undefined {
  return farm.find((f) => f.forecast.length > 0)
}
