import { CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, XAxis, YAxis } from "recharts"
import { useLingui } from "@lingui/react/macro"
import { ChartContainer, type ChartConfig } from "@/components/ui/chart"
import { WEEK_DAYS, type OrchardState } from "@/hooks/useFarm"
import { useFormat } from "@/lib/format"
import { DAY_MS, HOUR_MS, type RainOutlook } from "@/lib/insights"
import { mergeByTime, steps, timeAxis, valueAxis, valuesOf } from "./shared"

const SHOWN_BEFORE_DAYS = 2

/**
 * The soil moisture of each orchard's driest station: what was measured, and
 * dashed where it is heading at its current pace, up to its limit or a week
 * ahead. The band is the forecast rain, which the pace does not know about.
 */
function SoilChart({ farm, rain, now }: { farm: OrchardState[]; rain: RainOutlook; now: number }) {
  const { t } = useLingui()
  const format = useFormat()
  const from = now - SHOWN_BEFORE_DAYS * DAY_MS

  const data = mergeByTime(
    farm.flatMap(({ driest, limit }, i) => {
      const last = driest?.readings.at(-1)
      if (!driest || !last) return []
      const { daysLeft, fallingPerDay } = driest
      // Towards the limit when the station is heading there, else at its pace, for a week.
      const reaches = limit !== undefined && daysLeft !== undefined && daysLeft > 0
      const perDay = reaches ? (last.value - limit) / daysLeft : (fallingPerDay ?? 0)
      const days = reaches && daysLeft < WEEK_DAYS ? daysLeft : WEEK_DAYS
      const start = Date.parse(last.timestamp)
      return [
        {
          key: `m${i}`,
          points: driest.readings.map((r) => ({ time: Date.parse(r.timestamp), value: r.value })).filter((p) => p.time >= from),
        },
        {
          key: `p${i}`,
          points: [
            { time: start, value: last.value },
            { time: start + days * DAY_MS, value: Math.max(0, last.value - perDay * days) },
          ],
        },
      ]
    })
  )
  const limits = [...new Set(farm.flatMap((state) => state.limit ?? []))]
  const values = valuesOf(data)
  const config: ChartConfig = Object.fromEntries(farm.map((s, i) => [`m${i}`, { label: s.orchard.name, color: s.color }]))

  return (
    <ChartContainer config={config} className="aspect-auto h-[180px] w-full">
      <LineChart accessibilityLayer data={data} margin={{ left: 0, right: 12, top: 8, bottom: 0 }}>
        <CartesianGrid />
        <XAxis {...timeAxis(format, [from, now + WEEK_DAYS * DAY_MS])} />
        <YAxis
          {...valueAxis}
          {...steps(Math.max(0, Math.min(...values, ...limits) - 3), Math.min(100, Math.max(...values, ...limits) + 3), 10)}
          tickFormatter={(value: number) => format.percent(value)}
        />
        {rain.from !== undefined && rain.until !== undefined && (
          <ReferenceArea
            x1={rain.from}
            x2={rain.until + HOUR_MS}
            fill="var(--wet)"
            fillOpacity={0.12}
            ifOverflow="hidden"
            label={{ value: t`Rain`, position: "insideTop", fill: "var(--wet)", fontSize: 11 }}
          />
        )}
        <ReferenceLine
          x={now}
          stroke="var(--muted-foreground)"
          label={{ value: t`Now`, position: "insideTopRight", fill: "var(--muted-foreground)", fontSize: 11 }}
        />
        {limits.map((limit, i) => (
          <ReferenceLine
            key={limit}
            y={limit}
            stroke="var(--foreground)"
            strokeDasharray="4 4"
            label={i === 0 ? { value: t`Your limit`, position: "insideBottomRight", fill: "var(--foreground)", fontSize: 11 } : undefined}
          />
        ))}
        {farm.flatMap((state, i) => [
          <Line key={`m${i}`} dataKey={`m${i}`} type="monotone" stroke={state.color} strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />,
          <Line key={`p${i}`} dataKey={`p${i}`} type="linear" stroke={state.color} strokeWidth={2} strokeDasharray="5 5" dot={false} connectNulls isAnimationActive={false} />,
        ])}
      </LineChart>
    </ChartContainer>
  )
}

export default SoilChart
