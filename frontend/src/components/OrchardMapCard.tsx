import { lazy, Suspense, useMemo, useState } from "react"
import { Link, useNavigate } from "react-router"
import type z from "zod"
import type { schemas } from "generated.api"
import { useLatestMetricValues } from "@/hooks/useMetrics"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card"
import { Skeleton } from "./ui/skeleton"
import type { MapStation } from "./map/StationsMap"

// MapLibre is large; only load it for orchards that have something to show.
const StationsMap = lazy(() => import("./map/StationsMap"))

type Station = z.infer<typeof schemas.Station>
type MapMetric = "soil_moisture" | "temperature"

const METRICS: { key: MapMetric; label: string; unit: string }[] = [
  { key: "soil_moisture", label: "Soil moisture", unit: "%" },
  { key: "temperature", label: "Temperature", unit: "°C" },
]

// One hue, light to dark = low to high, stepped so neighbouring classes stay
// distinguishable on the marker's white chip. The value itself is always
// printed next to the dot, so colour is never the only carrier.
const VALUE_RAMP = ["#84b9f3", "#519ced", "#257de0", "#1b64be", "#0e3d7e"]

// Readings arrive hourly; anything older than this is called out as stale
// so an offline station's last value isn't read as the current state.
const STALE_AFTER_MS = 2 * 60 * 60 * 1000

function rampColor(value: number, min: number, max: number): string {
  if (max === min) return VALUE_RAMP[Math.floor(VALUE_RAMP.length / 2)]
  const t = (value - min) / (max - min)
  return VALUE_RAMP[Math.min(VALUE_RAMP.length - 1, Math.floor(t * VALUE_RAMP.length))]
}

function formatAge(timestamp: string): string | null {
  const ageMs = Date.now() - new Date(timestamp).getTime()
  if (!(ageMs > STALE_AFTER_MS)) return null
  const hours = Math.round(ageMs / (60 * 60 * 1000))
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} d ago`
}

function OrchardMapCard({ stations }: { stations: Station[] }) {
  const navigate = useNavigate()
  const [metricKey, setMetricKey] = useState<MapMetric>("soil_moisture")
  const metric = METRICS.find((m) => m.key === metricKey)!

  const stationIds = useMemo(() => stations.map((s) => s.id), [stations])
  const { latest, isPending } = useLatestMetricValues(stationIds, metricKey)

  const formatValue = (value: number) => `${value.toFixed(1)}${metric.unit}`

  // The scale spans the stations on the map, so it shows how they differ
  // from each other right now rather than against a fixed range.
  const { mapStations, min, max, hasValues } = useMemo(() => {
    const placed = stations.filter((s) => s.location)
    const values = placed.flatMap((s) => latest[s.id]?.value ?? [])
    const min = Math.min(...values)
    const max = Math.max(...values)
    const mapStations: MapStation[] = placed.map((s) => {
      const reading = latest[s.id]
      return {
        id: s.id,
        name: s.name,
        latitude: s.location!.latitude,
        longitude: s.location!.longitude,
        valueLabel: reading && `${reading.value.toFixed(1)}${metric.unit}`,
        color: reading && rampColor(reading.value, min, max),
      }
    })
    return { mapStations, min, max, hasValues: values.length > 0 }
  }, [stations, latest, metric.unit])

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <CardTitle>Map</CardTitle>
            <CardDescription>Latest reading at each station</CardDescription>
          </div>
          <div className="flex items-center rounded-lg border bg-card" role="group" aria-label="Metric shown on the map">
            {METRICS.map((m, i) => (
              <button
                key={m.key}
                onClick={() => setMetricKey(m.key)}
                aria-pressed={metricKey === m.key}
                className={`px-3 py-1.5 text-sm font-medium transition-colors ${
                  metricKey === m.key
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                } ${i === 0 ? "rounded-l-lg" : ""} ${i === METRICS.length - 1 ? "rounded-r-lg" : ""}`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {mapStations.length === 0 ? (
          <div className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
            No station has a location yet. Open a station and choose “Set location” —
            ideally on your phone while standing next to it.
          </div>
        ) : (
          <div className="relative h-[360px] overflow-hidden rounded-lg border">
            <Suspense fallback={<Skeleton className="h-full w-full rounded-none" />}>
              <StationsMap stations={mapStations} onSelect={(id) => navigate(`/station/${id}`)} />
            </Suspense>
            {hasValues && (
              // Top-left: the bottom edge belongs to the imagery attribution,
              // which spans the full width on a phone.
              <div className="pointer-events-none absolute top-2 left-2 flex items-center gap-2 rounded-md border border-black/10 bg-white px-2 py-1 text-xs text-neutral-900 shadow-md">
                <span className="text-neutral-600">{metric.label}</span>
                {max === min ? (
                  <span className="tabular-nums">{formatValue(min)}</span>
                ) : (
                  <>
                    <span className="tabular-nums">{formatValue(min)}</span>
                    <span className="flex gap-0.5" aria-hidden>
                      {VALUE_RAMP.map((color) => (
                        <span key={color} className="h-2.5 w-4 rounded-[2px]" style={{ backgroundColor: color }} />
                      ))}
                    </span>
                    <span className="tabular-nums">{formatValue(max)}</span>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        <ul className="divide-y text-sm">
          {stations.map((s) => {
            const reading = latest[s.id]
            const age = reading && formatAge(reading.timestamp)
            return (
              <li key={s.id} className="flex items-center justify-between gap-3 py-2">
                <Link to={`/station/${s.id}`} className="min-w-0 truncate font-medium hover:underline">
                  {s.name}
                </Link>
                <span className="flex shrink-0 items-center gap-3 text-muted-foreground">
                  {!s.location && <span>Not on the map</span>}
                  {age && <span>{age}</span>}
                  <span className="w-16 text-right tabular-nums text-foreground">
                    {reading ? formatValue(reading.value) : isPending ? "…" : "—"}
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
      </CardContent>
    </Card>
  )
}

export default OrchardMapCard
