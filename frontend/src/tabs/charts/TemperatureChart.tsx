import { CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, XAxis, YAxis } from "recharts"
import { useLingui } from "@lingui/react/macro"
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart"
import type { OrchardState } from "@/hooks/useFarm"
import { useFormat } from "@/lib/format"
import { HOUR_MS } from "@/lib/insights"
import { mergeByTime, span, steps, timeAxis, timeTooltip, valueAxis, valuesOf } from "./shared"

/**
 * The forecast temperature of one or more orchards, a line each. The dashed
 * line is the start point; the shaded stretches are the hours at or below it.
 */
function TemperatureChart({ farm }: { farm: OrchardState[] }) {
  const { t } = useLingui()
  const format = useFormat()

  const data = mergeByTime(
    farm.map((state, i) => ({
      key: `s${i}`,
      points: state.forecast.flatMap((hour) =>
        hour.temperature === undefined ? [] : [{ time: Date.parse(hour.time), value: hour.temperature }]
      ),
    }))
  )
  const config: ChartConfig = Object.fromEntries(farm.map((s, i) => [`s${i}`, { label: s.orchard.name, color: s.color }]))
  const startPoints = [...new Set(farm.map((state) => state.points.start))]
  const values = valuesOf(data)
  // Always shows the start point, however warm the forecast is.
  const y = steps(Math.min(...values, ...startPoints) - 1, Math.max(...values, ...startPoints) + 1, 5)

  // Orchards that freeze at the same time are shaded once.
  const shaded: { from: number; until: number }[] = []
  const frost = farm.flatMap((state) => state.nights.flatMap((night) => night.frost ?? []))
  for (const { from, until } of frost.sort((a, b) => a.from - b.from)) {
    const last = shaded.at(-1)
    if (last && from <= last.until + HOUR_MS) last.until = Math.max(last.until, until)
    else shaded.push({ from, until })
  }

  return (
    <ChartContainer config={config} className="aspect-auto h-[190px] w-full">
      <LineChart accessibilityLayer data={data} margin={{ left: 0, right: 12, top: 8, bottom: 0 }}>
        <CartesianGrid />
        <XAxis {...timeAxis(format, span(data))} />
        <YAxis {...valueAxis} {...y} tickFormatter={(value: number) => `${format.number(value, 0)}°`} />
        {shaded.map(({ from, until }) => (
          <ReferenceArea key={from} x1={from} x2={until + HOUR_MS} fill="var(--wet)" fillOpacity={0.16} ifOverflow="hidden" />
        ))}
        {startPoints.map((point, i) => (
          <ReferenceLine
            key={point}
            y={point}
            stroke="var(--wet)"
            strokeDasharray="4 4"
            label={i === 0 ? { value: t`Start point`, position: "insideBottomRight", fill: "var(--wet)", fontSize: 11 } : undefined}
          />
        ))}
        <ChartTooltip content={timeTooltip(format, (key) => config[key]?.label, format.temperature)} />
        {farm.map((state, i) => (
          <Line key={state.orchard.id} dataKey={`s${i}`} type="monotone" stroke={state.color} strokeWidth={2} dot={false} connectNulls />
        ))}
      </LineChart>
    </ChartContainer>
  )
}

export default TemperatureChart
