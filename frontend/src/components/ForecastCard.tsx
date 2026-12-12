import { Bar, CartesianGrid, ComposedChart, Line, XAxis, YAxis } from "recharts"
import { Trans, useLingui } from "@lingui/react/macro"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "./ui/chart"
import { useForecast } from "@/hooks/useForecast"
import { useFormat } from "@/lib/format"

const HOUR_MS = 60 * 60 * 1000
const HOURS_SHOWN = 48
const TICK_STEP_MS = 6 * HOUR_MS
// Keeps a drizzle from filling the whole height of the chart.
const MIN_RAIN_AXIS_MM = 2
// The rain axis ends on a multiple of this, so its three ticks are whole millimetres.
const RAIN_AXIS_STEP_MM = 2

/**
 * The public weather forecast for where an orchard lies, as stored by the server.
 * hasLocation says whether the orchard lies anywhere: it has a plot or a placed station.
 */
function ForecastCard({ orchardId, hasLocation }: { orchardId: string; hasLocation: boolean }) {
  const { data, isPending, isError } = useForecast(orchardId)
  const { t } = useLingui()
  const format = useFormat()

  const hours = (data?.hours ?? []).slice(0, HOURS_SHOWN).map((h) => ({
    time: new Date(h.time).getTime(),
    temperature: h.temperature,
    precipitation: h.precipitation,
  }))

  const chartConfig = {
    temperature: { label: t`Temperature`, color: "var(--chart-1)" },
    precipitation: { label: t`Rain`, color: "var(--chart-2)" },
  } satisfies ChartConfig

  const temperatures = hours.flatMap((h) => (h.temperature === undefined ? [] : [h.temperature]))
  const rain = hours.reduce((sum, h) => sum + (h.precipitation ?? 0), 0)
  const low = temperatures.length ? format.number(Math.min(...temperatures), 0) : undefined
  const high = temperatures.length ? format.number(Math.max(...temperatures), 0) : undefined
  const rainTotal = format.number(rain, 1)
  const wettestHour = Math.max(MIN_RAIN_AXIS_MM, ...hours.map((h) => h.precipitation ?? 0))
  const rainAxisMax = Math.ceil(wettestHour / RAIN_AXIS_STEP_MM) * RAIN_AXIS_STEP_MM

  // Ticks on real clock times (0:00, 6:00, ...), walking forward from local
  // midnight of the first day, as the sensor charts do.
  const ticks: number[] = []
  if (hours.length > 0) {
    const first = hours[0].time
    const last = hours[hours.length - 1].time
    const dayStart = new Date(first)
    dayStart.setHours(0, 0, 0, 0)
    for (let tick = dayStart.getTime(); tick <= last; tick += TICK_STEP_MS) {
      if (tick >= first) ticks.push(tick)
    }
  }
  // Midnight carries the name of the day that starts there.
  const formatTick = (time: number) =>
    new Date(time).getHours() === 0 ? format.weekday(time) : format.time(time)

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardDescription>
          <Trans>Weather forecast · next 48 hours for this orchard</Trans>
        </CardDescription>
        <CardTitle className="text-base font-medium">
          {isPending ? (
            <span className="text-muted-foreground text-sm font-normal">
              <Trans>Loading...</Trans>
            </span>
          ) : isError ? (
            <span className="text-destructive text-sm font-normal">
              <Trans>Failed to load</Trans>
            </span>
          ) : !hasLocation ? (
            <span className="text-muted-foreground text-sm font-normal">
              <Trans>Set the orchard's parcel or a station's location to see the weather forecast.</Trans>
            </span>
          ) : low === undefined ? (
            <span className="text-muted-foreground text-sm font-normal">
              <Trans>The forecast is being fetched. It appears within 15 minutes.</Trans>
            </span>
          ) : (
            <span className="tabular-nums">{t`Low ${low}°C · high ${high}°C · ${rainTotal} mm rain`}</span>
          )}
        </CardTitle>
      </CardHeader>
      {low !== undefined && (
        <CardContent className="px-2 pt-0 pb-4">
          <ChartContainer config={chartConfig} className="h-[180px] w-full">
            <ComposedChart accessibilityLayer data={hours} margin={{ left: -4, right: -4, top: 4, bottom: 0 }}>
              <CartesianGrid vertical={false} />
              <XAxis
                dataKey="time"
                type="number"
                scale="time"
                domain={["dataMin", "dataMax"]}
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                tickFormatter={formatTick}
                ticks={ticks}
              />
              <YAxis
                yAxisId="temperature"
                tickLine={false}
                axisLine={false}
                tickMargin={4}
                tickFormatter={(value: number) => `${format.number(value, 0)}°C`}
                width={48}
                tickCount={5}
              />
              <YAxis
                yAxisId="precipitation"
                orientation="right"
                tickLine={false}
                axisLine={false}
                tickMargin={4}
                tickFormatter={(value: number) => `${format.number(value, 0)} mm`}
                width={48}
                domain={[0, rainAxisMax]}
                ticks={[0, rainAxisMax / 2, rainAxisMax]}
              />
              <ChartTooltip
                cursor={false}
                content={
                  <ChartTooltipContent
                    labelFormatter={(_label, payload) => {
                      const time = payload?.[0]?.payload?.time
                      return time ? format.dateTime(time) : ""
                    }}
                    formatter={(value, name) => (
                      <div className="flex w-full justify-between gap-4">
                        <span className="text-muted-foreground">
                          {chartConfig[name as keyof typeof chartConfig].label}
                        </span>
                        <span className="font-medium tabular-nums">
                          {name === "temperature"
                            ? `${format.number(Number(value), 1)}°C`
                            : `${format.number(Number(value), 1)} mm`}
                        </span>
                      </div>
                    )}
                  />
                }
              />
              <Bar
                yAxisId="precipitation"
                dataKey="precipitation"
                fill="var(--color-precipitation)"
                barSize={6}
                radius={[2, 2, 0, 0]}
              />
              <Line
                yAxisId="temperature"
                dataKey="temperature"
                type="monotone"
                stroke="var(--color-temperature)"
                strokeWidth={2}
                dot={false}
              />
            </ComposedChart>
          </ChartContainer>
          {data?.source === "open-meteo" && (
            <p className="px-4 pt-2 text-xs text-muted-foreground">
              <Trans>
                Weather data by{" "}
                <a className="underline" href="https://open-meteo.com/" target="_blank" rel="noreferrer">
                  Open-Meteo.com
                </a>
              </Trans>
            </p>
          )}
        </CardContent>
      )}
    </Card>
  )
}

export default ForecastCard
