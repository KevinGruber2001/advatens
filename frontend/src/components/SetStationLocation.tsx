import { lazy, Suspense, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import type z from "zod"
import type { schemas } from "generated.api"
import { LocateFixed } from "lucide-react"
import { useApiClient } from "@/hooks/useApiClient"
import { apiErrorMessage } from "@/lib/apiError"
import { formatCoordinates, type LatLng } from "@/lib/geo"
import { Button } from "./ui/button"
import { Skeleton } from "./ui/skeleton"
import { SheetDescription, SheetHeader, SheetTitle } from "./ui/sheet"

const LocationPickerMap = lazy(() => import("./map/LocationPickerMap"))

type Station = z.infer<typeof schemas.Station>
type StationLocation = z.infer<typeof schemas.StationLocation>

// Tree rows are a few metres apart; beyond this the fix can't tell them
// apart and the pin is worth checking against the imagery.
const POOR_ACCURACY_M = 15

function geolocationErrorMessage(error: GeolocationPositionError): string {
  switch (error.code) {
    case error.PERMISSION_DENIED:
      return "Location access was denied. Allow it in your browser settings, or place the pin on the map instead."
    case error.TIMEOUT:
      return "Couldn't get a position fix in time. Try again with a clear view of the sky, or place the pin on the map."
    default:
      return "Your position isn't available right now. Place the pin on the map instead."
  }
}

function SetStationLocation({
  station,
  nearby,
  onDone,
}: {
  station: Station
  // Positions of the orchard's other stations, to open the map nearby.
  nearby: LatLng[]
  onDone: () => void
}) {
  const apiClient = useApiClient()
  const queryClient = useQueryClient()

  const [position, setPosition] = useState<StationLocation | null>(station.location ?? null)
  const [locating, setLocating] = useState(false)
  const [geoError, setGeoError] = useState<string | null>(null)

  const onSuccess = () => {
    queryClient.invalidateQueries({ queryKey: ["orchard", "list"] })
    onDone()
  }

  const saveMutation = useMutation({
    mutationFn: (location: StationLocation) =>
      apiClient.setStationLocation(location, { params: { stationId: station.id } }),
    onSuccess,
  })

  const removeMutation = useMutation({
    mutationFn: () => apiClient.clearStationLocation(undefined, { params: { stationId: station.id } }),
    onSuccess,
  })

  const useMyLocation = () => {
    setGeoError(null)
    if (!("geolocation" in navigator)) {
      setGeoError("This browser can't share its position. Place the pin on the map instead.")
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (result) => {
        setLocating(false)
        setPosition({
          latitude: result.coords.latitude,
          longitude: result.coords.longitude,
          accuracy_m: Math.round(result.coords.accuracy * 10) / 10,
        })
      },
      (error) => {
        setLocating(false)
        setGeoError(geolocationErrorMessage(error))
      },
      // A cached or coarse (Wi-Fi/cell) fix can be hundreds of metres off.
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 }
    )
  }

  const saved = station.location
  const unchanged =
    !!position &&
    !!saved &&
    position.latitude === saved.latitude &&
    position.longitude === saved.longitude
  const busy = saveMutation.isPending || removeMutation.isPending

  return (
    <>
      <SheetHeader>
        <SheetTitle>Station location</SheetTitle>
        <SheetDescription>
          Stand next to “{station.name}” and use your phone's position, then drag the pin if it's
          off. You can also click the map to place it by hand.
        </SheetDescription>
      </SheetHeader>

      <div className="flex min-h-0 flex-1 flex-col gap-4 px-4 pb-4">
        <Button variant="outline" onClick={useMyLocation} disabled={locating || busy}>
          <LocateFixed className="size-4" />
          {locating ? "Getting position…" : "Use my location"}
        </Button>
        {geoError && (
          <p role="alert" className="text-sm text-destructive">
            {geoError}
          </p>
        )}

        <div className="min-h-64 flex-1 overflow-hidden rounded-lg border">
          <Suspense fallback={<Skeleton className="h-full w-full rounded-none" />}>
            <LocationPickerMap
              value={position}
              nearby={nearby}
              // A hand-placed pin has no measured accuracy.
              onPick={(picked) => setPosition(picked)}
            />
          </Suspense>
        </div>

        <div className="text-sm" aria-live="polite">
          {position ? (
            <>
              <p className="font-medium tabular-nums">{formatCoordinates(position)}</p>
              <p className="text-muted-foreground">
                {position.accuracy_m === undefined
                  ? "Pin placed by hand"
                  : position.accuracy_m > POOR_ACCURACY_M
                    ? `Accurate to about ${Math.round(position.accuracy_m)} m — check the pin against the imagery and drag it if needed`
                    : `Accurate to about ${Math.round(position.accuracy_m)} m`}
              </p>
            </>
          ) : (
            <p className="text-muted-foreground">No location set yet.</p>
          )}
        </div>

        {(saveMutation.error ?? removeMutation.error) && (
          <p role="alert" className="text-sm text-destructive">
            {apiErrorMessage(saveMutation.error ?? removeMutation.error)}
          </p>
        )}

        <div className="flex items-center gap-2">
          <Button
            onClick={() => position && saveMutation.mutate(position)}
            disabled={!position || unchanged || busy}
          >
            {saveMutation.isPending ? "Saving…" : "Save location"}
          </Button>
          {saved && (
            <Button variant="ghost" onClick={() => removeMutation.mutate()} disabled={busy}>
              Remove location
            </Button>
          )}
        </div>
      </div>
    </>
  )
}

export default SetStationLocation
