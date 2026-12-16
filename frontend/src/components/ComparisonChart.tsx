import { useQueries } from "@tanstack/react-query"
import { metricsQuery } from "@/hooks/useMetrics"
import { useApiClient } from "@/hooks/useApiClient"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "./ui/chart"
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts"
import { i18n, type MessageDescriptor } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { useFormat } from "@/lib/format"

const STATION_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
]

const metricInfo: Record<string, { label: MessageDescriptor; unit: string; description: MessageDescriptor }> = {
  temperature: { label: msg`Temperature`, unit: "°C", description: msg`Ambient temperature across stations` },
  soil_moisture: {
    label: msg`Soil Moisture`,
    unit: "%",
    description: msg`Relative to each sensor's dry/wet calibration`,
  },
}

type Station = { id: string; name: string }

/** One metric of several stations in one chart, a line per station. */
function ComparisonChart({
  stations,
  metricType,
  startTime,
}: {
  stations: Station[]
  metricType: "temperature" | "soil_moisture"
  /** Where the chart starts; the API's own default if left out. */
  startTime?: string
}) {
  const info = metricInfo[metricType]
  const format = useFormat()

  // Fetch metrics for each station
  const apiClient = useApiClient()
  const results = useQueries({
    queries: stations.map((s) => metricsQuery(apiClient, s.id, metricType, startTime)),
  })

  const anyLoading = results.some((r) => r.isPending)
  const allError = results.every((r) => r.isError)

  // Merge data into a single time-indexed array
  // Use the first station's timestamps as the baseline
  const baseData = results[0]?.data
  const merged = baseData?.map((point, i) => {
    const row: Record<string, unknown> = { timestamp: point.timestamp }
    results.forEach((r, idx) => {
      row[`station_${idx}`] = r.data?.[i]?.value ?? null
    })
    return row
  }) ?? []

  const chartConfig: ChartConfig = {}
  stations.forEach((s, idx) => {
    chartConfig[`station_${idx}`] = {
      label: s.name,
      color: STATION_COLORS[idx % STATION_COLORS.length],
    }
  })

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle>{i18n._(info.label)}</CardTitle>
        <CardDescription>{i18n._(info.description)}</CardDescription>
      </CardHeader>
      <CardContent className="px-2 pb-4">
        {anyLoading ? (
          <div className="h-[200px] flex items-center justify-center text-sm text-muted-foreground">
            <Trans>Loading...</Trans>
          </div>
        ) : allError ? (
          <div className="h-[200px] flex items-center justify-center text-sm text-destructive">
            <Trans>Failed to load</Trans>
          </div>
        ) : (
          <ChartContainer config={chartConfig} className="h-[200px] w-full">
            <LineChart data={merged} margin={{ left: 0, right: 8, top: 4, bottom: 0 }}>
              <CartesianGrid vertical={false} />
              <XAxis
                dataKey="timestamp"
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                tickFormatter={format.time}
                minTickGap={50}
              />
              <YAxis hide domain={["auto", "auto"]} />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    labelFormatter={(_label, payload) => {
                      const ts = payload?.[0]?.payload?.timestamp
                      if (!ts) return ""
                      return format.dateTime(ts)
                    }}
                    formatter={(value, name) => {
                      const idx = Number(String(name).replace("station_", ""))
                      const stationName = stations[idx]?.name ?? name
                      return [`${format.number(Number(value), 1)}${info.unit}`, stationName]
                    }}
                  />
                }
              />
              {stations.map((_, idx) => (
                <Line
                  key={idx}
                  dataKey={`station_${idx}`}
                  type="monotone"
                  stroke={STATION_COLORS[idx % STATION_COLORS.length]}
                  strokeWidth={2}
                  dot={false}
                  connectNulls
                />
              ))}
            </LineChart>
          </ChartContainer>
        )}
        <div className="flex flex-wrap gap-4 px-4 pt-2">
          {stations.map((s, idx) => (
            <div key={s.id} className="flex items-center gap-1.5 text-xs">
              <div
                className="size-2.5 rounded-full"
                style={{ backgroundColor: STATION_COLORS[idx % STATION_COLORS.length] }}
              />
              <span className="text-muted-foreground">{s.name}</span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

export default ComparisonChart
