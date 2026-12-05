import { useEffect, useRef } from "react"
import { AttributionControl, LngLatBounds, Map as MapLibreMap, Marker, NavigationControl } from "maplibre-gl"
import { MAP_MAX_ZOOM, satelliteStyle } from "@/lib/map"

export type MapStation = {
  id: string
  name: string
  latitude: number
  longitude: number
  // Preformatted latest reading ("43.2%"), or undefined when there is none.
  valueLabel?: string
  // Fill for the value dot; undefined renders the "no data" dot.
  color?: string
}

// The marker sits on satellite imagery rather than on the app surface, so it
// keeps one fixed light chip in both themes instead of following the theme.
function buildMarkerElement(station: MapStation, onSelect: (id: string) => void) {
  const button = document.createElement("button")
  button.type = "button"
  button.className =
    "group flex cursor-pointer items-center gap-1.5 rounded-full border border-black/10 bg-white py-1 pr-2.5 pl-1.5 text-xs font-medium text-neutral-900 shadow-md outline-none hover:z-10 focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-white"
  button.setAttribute(
    "aria-label",
    `${station.name}: ${station.valueLabel ?? "no recent reading"}. Open station.`
  )

  const dot = document.createElement("span")
  dot.className = "size-3 shrink-0 rounded-full"
  if (station.color) {
    dot.style.backgroundColor = station.color
  } else {
    dot.className += " border border-dashed border-neutral-400"
  }

  // The name stays hidden until hover/focus so neighbouring stations don't
  // bury each other; the list below the map carries it for touch users.
  const name = document.createElement("span")
  name.className = "hidden max-w-40 truncate text-neutral-600 group-hover:inline group-focus-visible:inline"
  name.textContent = station.name

  const value = document.createElement("span")
  value.className = "tabular-nums"
  value.textContent = station.valueLabel ?? "—"

  button.append(dot, name, value)
  button.addEventListener("click", () => onSelect(station.id))
  return button
}

function StationsMap({
  stations,
  onSelect,
}: {
  stations: MapStation[]
  onSelect: (stationId: string) => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const onSelectRef = useRef(onSelect)

  useEffect(() => {
    onSelectRef.current = onSelect
  }, [onSelect])

  useEffect(() => {
    const map = new MapLibreMap({
      container: containerRef.current!,
      style: satelliteStyle,
      maxZoom: MAP_MAX_ZOOM,
      attributionControl: false,
      // Orchard rows are read north-up; rotating only disorients.
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
    })
    map.touchZoomRotate.disableRotation()
    map.addControl(new NavigationControl({ showCompass: false }), "top-right")
    map.addControl(new AttributionControl({ compact: true }), "bottom-right")
    mapRef.current = map
    return () => {
      map.remove()
      mapRef.current = null
    }
  }, [])

  // Frame the stations whenever the set of positions changes — not on every
  // reading refresh, which would yank the view away from where the user panned.
  const positionsKey = stations.map((s) => `${s.id}:${s.latitude},${s.longitude}`).join("|")
  useEffect(() => {
    const map = mapRef.current
    if (!map || stations.length === 0) return
    const bounds = new LngLatBounds()
    stations.forEach((s) => bounds.extend([s.longitude, s.latitude]))
    map.fitBounds(bounds, { padding: 64, maxZoom: 18, animate: false })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on positions only, see above
  }, [positionsKey])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const markers = stations.map((station) =>
      new Marker({ element: buildMarkerElement(station, (id) => onSelectRef.current(id)) })
        .setLngLat([station.longitude, station.latitude])
        .addTo(map)
    )
    return () => markers.forEach((marker) => marker.remove())
  }, [stations])

  return <div ref={containerRef} className="h-full w-full" />
}

export default StationsMap
