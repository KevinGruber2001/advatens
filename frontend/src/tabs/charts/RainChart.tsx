import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { useLingui } from "@lingui/react/macro"
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart"
import { useFormat } from "@/lib/format"
import type { ForecastHour } from "@/lib/insights"
import { span, steps, timeAxis, timeTooltip, valueAxis } from "./shared"

// Keeps a drizzle from filling the whole height of the chart.
const MIN_AXIS_MM = 2

/** The forecast rain, hour by hour, on the same time axis as the temperature above it. */
function RainChart({ hours }: { hours: ForecastHour[] }) {
  const { t } = useLingui()
  const format = useFormat()
  const data = hours.map((hour) => ({ time: Date.parse(hour.time), rain: hour.precipitation ?? 0 }))
  const config = { rain: { label: t`Rain`, color: "var(--wet)" } } satisfies ChartConfig
  const millimetres = (value: number, decimals: number) => `${format.number(value, decimals)}\u00a0mm`

  return (
    <ChartContainer config={config} className="aspect-auto h-[130px] w-full">
      <BarChart accessibilityLayer data={data} margin={{ left: 0, right: 12, top: 8, bottom: 0 }}>
        <CartesianGrid />
        <XAxis {...timeAxis(format, span(data))} />
        <YAxis
          {...valueAxis}
          {...steps(0, Math.max(MIN_AXIS_MM, ...data.map((row) => row.rain)), 2)}
          tickMargin={2}
          tickFormatter={(value: number) => millimetres(value, 0)}
        />
        <ChartTooltip cursor={false} content={timeTooltip(format, () => config.rain.label, (value) => millimetres(value, 1))} />
        <Bar dataKey="rain" fill="var(--color-rain)" barSize={3} radius={[1.5, 1.5, 0, 0]} />
      </BarChart>
    </ChartContainer>
  )
}

export default RainChart
