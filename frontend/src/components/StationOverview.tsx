import { useState, useMemo } from "react"
import { Link, useParams, useNavigate } from "react-router"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import AppAreaChart from "./AppAreaChart"
import ForecastCard from "./ForecastCard"
import { batteryVoltageToPercent } from "@/lib/battery"
import { useOrchards } from "@/hooks/useOrchards"
import { useApiClient } from "@/hooks/useApiClient"
import { Radio, ChevronLeft, ChevronRight, MapPin, Pencil, Trash2 } from "lucide-react"
import { i18n, type MessageDescriptor } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { useFormat } from "@/lib/format"
import { Button } from "./ui/button"
import { Sheet, SheetContent, SheetTrigger } from "./ui/sheet"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "./ui/alert-dialog"
import RenameStation from "./RenameStation"
import SetStationLocation from "./SetStationLocation"
import { formatCoordinates, type LatLng } from "@/lib/geo"
import type z from "zod"
import type { schemas } from "generated.api"

type Station = z.infer<typeof schemas.Station>

function StationHeaderActions({
  stationId,
  stationName,
  orchardId,
  station,
  nearby,
  canSetLocation,
}: {
  stationId: string
  stationName: string
  orchardId?: string
  // Undefined until the orchard list has loaded.
  station?: Station
  nearby: LatLng[]
  // Same rule as the server: viewers may not move a station.
  canSetLocation: boolean
}) {
  const apiClient = useApiClient()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [locationOpen, setLocationOpen] = useState(false)
  const { t } = useLingui()

  const mutation = useMutation({
    mutationFn: () => apiClient.deleteStation(undefined, { params: { stationId } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["orchard", "list"] })
      navigate(orchardId ? `/orchard/${orchardId}` : "/")
    },
  })

  return (
    <div className="ml-auto flex items-center gap-2">
      {canSetLocation && (
        <Sheet open={locationOpen} onOpenChange={setLocationOpen}>
          <SheetTrigger asChild>
            <Button variant="outline" size="sm" disabled={!station}>
              <MapPin className="size-4" />
              {station?.location ? t`Location` : t`Set location`}
            </Button>
          </SheetTrigger>
          <SheetContent className="w-full sm:max-w-lg">
            {station && (
              <SetStationLocation
                station={station}
                nearby={nearby}
                onDone={() => setLocationOpen(false)}
              />
            )}
          </SheetContent>
        </Sheet>
      )}
      <Sheet>
        <SheetTrigger asChild>
          <Button variant="outline" size="sm">
            <Pencil className="size-4" />
            <Trans>Rename</Trans>
          </Button>
        </SheetTrigger>
        <SheetContent>
          <RenameStation stationId={stationId} currentName={stationName} />
        </SheetContent>
      </Sheet>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="outline" size="sm">
            <Trash2 className="size-4" />
            <Trans>Delete</Trans>
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <Trans>Delete "{stationName}"?</Trans>
            </AlertDialogTitle>
            <AlertDialogDescription>
              <Trans>This can't be undone.</Trans>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <Trans>Cancel</Trans>
            </AlertDialogCancel>
            <AlertDialogAction onClick={() => mutation.mutate()}>
              <Trans>Delete</Trans>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

type RangeKey = "6h" | "24h" | "48h" | "7d"

const RANGES: { key: RangeKey; label: MessageDescriptor; hours: number }[] = [
  { key: "6h", label: msg`6h`, hours: 6 },
  { key: "24h", label: msg`24h`, hours: 24 },
  { key: "48h", label: msg`48h`, hours: 48 },
  { key: "7d", label: msg`7d`, hours: 168 },
]

function StationOverview() {
  const { stationId } = useParams<{ stationId: string }>()
  const { data: orchards } = useOrchards()
  const { t } = useLingui()
  const format = useFormat()

  const [rangeKey, setRangeKey] = useState<RangeKey>("48h")
  const [offset, setOffset] = useState(0) // offset in hours from "now" (0 = latest)

  const rangeHours = RANGES.find((r) => r.key === rangeKey)!.hours

  const { startTime, endTime } = useMemo(() => {
    const now = Date.now()
    const end = new Date(now - offset * 60 * 60 * 1000)
    const start = new Date(end.getTime() - rangeHours * 60 * 60 * 1000)
    return {
      startTime: start.toISOString(),
      endTime: end.toISOString(),
    }
  }, [rangeHours, offset])

  const handleRangeChange = (key: RangeKey) => {
    setRangeKey(key)
    setOffset(0) // reset to latest when changing range
  }

  const handleBack = () => setOffset((prev) => prev + rangeHours)
  const handleForward = () => setOffset((prev) => Math.max(0, prev - rangeHours))

  const formatRangeLabel = () => {
    const end = new Date(Date.now() - offset * 60 * 60 * 1000)
    const start = new Date(end.getTime() - rangeHours * 60 * 60 * 1000)

    return `${format.dateTime(start)} — ${format.dateTime(end)}`
  }

  if (!stationId) {
    return (
      <div className="p-6 text-center text-muted-foreground">
        <Trans>Station not found</Trans>
      </div>
    )
  }

  const station = orchards
    ?.flatMap((o) => o.stations ?? [])
    .find((s) => s.id === stationId)

  // Where the rest of the orchard stands, so the location picker can open
  // nearby for a station that isn't placed yet.
  const orchard = orchards?.find((o) => o.id === station?.orchard_id)
  const nearby =
    orchard?.stations?.flatMap((s) => (s.id !== stationId && s.location ? [s.location] : [])) ?? []
  const stationName = station?.name ?? t`Station`
  const coordinates = station?.location ? formatCoordinates(station.location) : undefined

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-5 pt-3 pb-6 md:px-6">
      {/* A station belongs to an orchard: the way back up is always visible. */}
      <Link
        to={orchard ? `/orchard/${orchard.id}` : "/"}
        className="-ml-2 flex h-11 w-fit items-center gap-1 pr-3 text-sm font-medium text-muted-foreground"
      >
        <ChevronLeft className="size-5" aria-hidden />
        {orchard?.name ?? t`Back`}
      </Link>
      {/* Wraps so the three actions drop below the title on a phone. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Radio className="size-5" />
        </div>
        <div className="min-w-0">
          <h1 className="text-xl font-semibold">
            {stationName}
          </h1>
          <p className="text-sm text-muted-foreground">
            {!station
              ? t`Sensor metrics`
              : coordinates
                ? t`Sensor metrics · ${coordinates}`
                : t`Sensor metrics · no location set`}
          </p>
        </div>
        <StationHeaderActions
          stationId={stationId}
          stationName={stationName}
          orchardId={station?.orchard_id}
          station={station}
          nearby={nearby}
          canSetLocation={!!orchard && orchard.role !== "viewer"}
        />
      </div>

      {/* Looks ahead, so it stands apart from the time range below. */}
      {orchard && (
        <ForecastCard
          orchardId={orchard.id}
          hasLocation={!!orchard.plot || !!orchard.stations?.some((s) => s.location)}
        />
      )}

      {/* Time range controls */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center rounded-lg border bg-card">
          {RANGES.map((r) => (
            <button
              key={r.key}
              onClick={() => handleRangeChange(r.key)}
              className={`px-3 py-1.5 text-sm font-medium transition-colors ${
                rangeKey === r.key
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              } ${r.key === "6h" ? "rounded-l-lg" : ""} ${r.key === "7d" ? "rounded-r-lg" : ""}`}
            >
              {i18n._(r.label)}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" className="size-8" onClick={handleBack}>
            <ChevronLeft className="size-4" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="size-8"
            onClick={handleForward}
            disabled={offset === 0}
          >
            <ChevronRight className="size-4" />
          </Button>
          {offset > 0 && (
            <Button variant="ghost" size="sm" className="text-xs" onClick={() => setOffset(0)}>
              <Trans>Latest</Trans>
            </Button>
          )}
        </div>

        <span className="text-xs text-muted-foreground">{formatRangeLabel()}</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <AppAreaChart stationId={stationId} metricType="temperature" startTime={startTime} endTime={endTime} />
        <AppAreaChart stationId={stationId} metricType="soil_moisture" startTime={startTime} endTime={endTime} />
        <AppAreaChart
          stationId={stationId}
          metricType="battery_level"
          startTime={startTime}
          endTime={endTime}
          valueTransform={batteryVoltageToPercent}
        />
      </div>
    </div>
  )
}

export default StationOverview
