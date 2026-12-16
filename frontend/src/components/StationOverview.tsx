import { useState, useMemo } from "react"
import { useParams, useNavigate } from "react-router"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import AppAreaChart from "./AppAreaChart"
import { batteryVoltageToPercent } from "@/lib/battery"
import { useOrchards } from "@/hooks/useOrchards"
import { useApiClient } from "@/hooks/useApiClient"
import { ChevronLeft, ChevronRight, MapPin, Pencil, Trash2 } from "lucide-react"
import { i18n, type MessageDescriptor } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { useFormat } from "@/lib/format"
import { cn } from "@/lib/utils"
import { ACTION, DETAIL, PANEL, Page } from "@/tabs/Page"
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

const ACTION_BUTTON = cn(PANEL, "flex h-10 items-center justify-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold")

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
    <div className="grid auto-cols-fr grid-flow-col gap-2">
      {canSetLocation && (
        <Sheet open={locationOpen} onOpenChange={setLocationOpen}>
          <SheetTrigger asChild>
            <button type="button" className={ACTION_BUTTON} disabled={!station}>
              <MapPin className="size-4" aria-hidden />
              {station?.location ? t`Location` : t`Set location`}
            </button>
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
          <button type="button" className={ACTION_BUTTON}>
            <Pencil className="size-4" aria-hidden />
            <Trans>Rename</Trans>
          </button>
        </SheetTrigger>
        <SheetContent>
          <RenameStation stationId={stationId} currentName={stationName} />
        </SheetContent>
      </Sheet>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <button type="button" className={cn(ACTION_BUTTON, "text-destructive")}>
            <Trash2 className="size-4" aria-hidden />
            <Trans>Delete</Trans>
          </button>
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

    // Within a day the hours say more than the date.
    return rangeHours < 24 ? `${format.time(start)} – ${format.time(end)}` : `${format.day(start)} – ${format.day(end)}`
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
    // A station belongs to an orchard: that is where the way back leads.
    <Page
      back={orchard ? `/orchard/${orchard.id}` : "/"}
      eyebrow={!station ? "…" : (coordinates ?? t`No location set`)}
      title={stationName}
    >
      <StationHeaderActions
        stationId={stationId}
        stationName={stationName}
        orchardId={station?.orchard_id}
        station={station}
        nearby={nearby}
        canSetLocation={!!orchard && orchard.role !== "viewer"}
      />

      {/* The time range, and the way back and forth through it. */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 pt-1">
        <div className="flex rounded-lg bg-muted p-0.5">
          {RANGES.map((r) => (
            <button
              key={r.key}
              type="button"
              aria-pressed={rangeKey === r.key}
              onClick={() => handleRangeChange(r.key)}
              className={cn(
                "h-8 rounded-md px-2.5 font-mono text-xs font-semibold",
                rangeKey === r.key ? "bg-primary text-primary-foreground" : "text-muted-foreground"
              )}
            >
              {i18n._(r.label)}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          {offset > 0 && (
            <button type="button" className={cn(ACTION, "mr-1")} onClick={() => setOffset(0)}>
              <Trans>Latest</Trans>
            </button>
          )}
          <button type="button" aria-label={t`Earlier`} onClick={handleBack} className="flex size-8 items-center justify-center text-muted-foreground">
            <ChevronLeft className="size-4" aria-hidden />
          </button>
          <span className={DETAIL}>{formatRangeLabel()}</span>
          <button
            type="button"
            aria-label={t`Later`}
            onClick={handleForward}
            disabled={offset === 0}
            className="flex size-8 items-center justify-center text-muted-foreground disabled:opacity-30"
          >
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </div>
      </div>

      <AppAreaChart stationId={stationId} metricType="temperature" startTime={startTime} endTime={endTime} />
      <AppAreaChart stationId={stationId} metricType="soil_moisture" startTime={startTime} endTime={endTime} />
      <AppAreaChart
        stationId={stationId}
        metricType="battery_level"
        startTime={startTime}
        endTime={endTime}
        valueTransform={batteryVoltageToPercent}
      />
    </Page>
  )
}

export default StationOverview
