// What the forecast and soil charts have in common: their time axis, their
// value axis, how several series become one table, and their tooltip.
import type { ReactNode } from "react"
import { ChartTooltipContent } from "@/components/ui/chart"
import type { Format } from "@/lib/format"
import { DAY_MS } from "@/lib/insights"

/** Every local midnight between two times: where a time axis is labelled with the day that starts there. */
function midnights(from: number, to: number): number[] {
  const ticks: number[] = []
  const first = new Date(from)
  first.setHours(24, 0, 0, 0)
  // Stepping by date rather than by 24 hours, so a clock change does not shift the ticks.
  for (const day = first; day.getTime() <= to; day.setDate(day.getDate() + 1)) ticks.push(day.getTime())
  return ticks
}

/** A time axis over `domain`, labelled with the weekday at each midnight. */
export const timeAxis = (format: Format, domain: [number, number]) =>
  ({
    dataKey: "time",
    type: "number",
    scale: "time",
    domain,
    ticks: midnights(...domain),
    tickFormatter: (time: number) => format.weekday(time),
    tickLine: false,
    axisLine: false,
    tickMargin: 8,
  }) as const

/** The same width on every chart, so charts stacked on a page line up. */
export const valueAxis = { width: 40, tickLine: false, axisLine: false, tickMargin: 4 } as const

/** An axis from below `min` to above `max` in whole steps, with a tick on each. */
export function steps(min: number, max: number, step: number): { domain: [number, number]; ticks: number[] } {
  const low = Math.floor(min / step) * step
  const high = Math.ceil(max / step) * step
  return { domain: [low, high], ticks: Array.from({ length: (high - low) / step + 1 }, (_, i) => low + i * step) }
}

type Row = { time: number } & Record<string, number>

/** One row per time from several series, a column per series, oldest first. */
export function mergeByTime(series: { key: string; points: { time: number; value: number }[] }[]): Row[] {
  const rows = new Map<number, Row>()
  for (const { key, points } of series) {
    for (const { time, value } of points) rows.set(time, { ...rows.get(time), time, [key]: value })
  }
  return [...rows.values()].sort((a, b) => a.time - b.time)
}

/** Every value in the rows, whichever series it belongs to: what a value axis has to cover. */
export function valuesOf(rows: Row[]): number[] {
  return rows.flatMap((row) => Object.keys(row).flatMap((key) => (key === "time" ? [] : [row[key]])))
}

/** The first and the last time of the rows; the next three days when there are none. */
export function span(rows: Row[]): [number, number] {
  return rows.length ? [rows[0].time, rows[rows.length - 1].time] : [Date.now(), Date.now() + 3 * DAY_MS]
}

/** A tooltip headed by the time, with a named value on each line. */
export function timeTooltip(format: Format, name: (key: string) => ReactNode, write: (value: number) => string) {
  return (
    <ChartTooltipContent
      labelFormatter={(_label, payload) => {
        const time = payload?.[0]?.payload?.time
        return time ? format.weekdayTime(time) : ""
      }}
      formatter={(value, key) => (
        <div className="flex w-full justify-between gap-4">
          <span className="text-muted-foreground">{name(String(key))}</span>
          <span className="font-medium tabular-nums">{write(Number(value))}</span>
        </div>
      )}
    />
  )
}
