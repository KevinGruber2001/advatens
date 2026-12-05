import { useEffect, useRef } from "react"
import { AttributionControl, LngLatBounds, Map as MapLibreMap, Marker, NavigationControl } from "maplibre-gl"
import { MAP_MAX_ZOOM, satelliteStyle } from "@/lib/map"
import type { LatLng } from "@/lib/geo"

// Close enough to tell tree rows apart when a position is first shown.
const PLACED_ZOOM = 18

function LocationPickerMap({
  value,
  nearby,
  onPick,
}: {
  // Current pin position; null while the station is unplaced.
  value: LatLng | null
  // Other stations of the orchard, used to open the map in the right place
  // when this station has no position yet.
  nearby: LatLng[]
  // Called when the user places the pin by clicking the map or dragging it.
  onPick: (position: LatLng) => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const markerRef = useRef<Marker | null>(null)
  const onPickRef = useRef(onPick)
  // Read once at mount to choose the opening view.
  const initialRef = useRef({ value, nearby })

  useEffect(() => {
    onPickRef.current = onPick
  }, [onPick])

  useEffect(() => {
    const { value: initialValue, nearby: initialNearby } = initialRef.current
    const map = new MapLibreMap({
      container: containerRef.current!,
      style: satelliteStyle,
      maxZoom: MAP_MAX_ZOOM,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      center: initialValue ? [initialValue.longitude, initialValue.latitude] : [0, 20],
      zoom: initialValue ? PLACED_ZOOM : 1,
    })
    map.touchZoomRotate.disableRotation()
    map.addControl(new NavigationControl({ showCompass: false }), "top-right")
    map.addControl(new AttributionControl({ compact: true }), "bottom-right")
    map.getCanvas().style.cursor = "crosshair"

    if (!initialValue && initialNearby.length > 0) {
      const bounds = new LngLatBounds()
      initialNearby.forEach((p) => bounds.extend([p.longitude, p.latitude]))
      map.fitBounds(bounds, { padding: 64, maxZoom: 17, animate: false })
    }

    map.on("click", (e) => {
      onPickRef.current({ latitude: e.lngLat.lat, longitude: e.lngLat.lng })
    })

    mapRef.current = map
    return () => {
      markerRef.current = null
      map.remove()
      mapRef.current = null
    }
  }, [])

  const latitude = value?.latitude
  const longitude = value?.longitude
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    if (latitude === undefined || longitude === undefined) {
      markerRef.current?.remove()
      markerRef.current = null
      return
    }

    if (!markerRef.current) {
      const marker = new Marker({ draggable: true, color: "#257de0" })
      marker.on("dragend", () => {
        const { lat, lng } = marker.getLngLat()
        onPickRef.current({ latitude: lat, longitude: lng })
      })
      marker.setLngLat([longitude, latitude]).addTo(map)
      markerRef.current = marker
    } else {
      markerRef.current.setLngLat([longitude, latitude])
    }

    // Bring the pin into view when it lands off-screen or the map is still
    // zoomed out (e.g. after "Use my location"); leave the view alone when
    // the user is fine-tuning a pin they can already see.
    const visible = map.getBounds().contains([longitude, latitude])
    if (!visible || map.getZoom() < 15) {
      map.easeTo({
        center: [longitude, latitude],
        zoom: Math.max(map.getZoom(), PLACED_ZOOM),
        duration: 600,
      })
    }
  }, [latitude, longitude])

  return <div ref={containerRef} className="h-full w-full" />
}

export default LocationPickerMap
