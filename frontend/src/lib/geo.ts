export type LatLng = { latitude: number; longitude: number }

// ~1 m at 5 decimals — finer than any phone fix, and it keeps readouts short.
export function formatCoordinates({ latitude, longitude }: LatLng): string {
  return `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`
}
