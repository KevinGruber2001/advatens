// PROTOTYPE ONLY. Stations have no location in the API yet, so they are spread inside the plot.
// Replace with real coordinates once each station carries them.
import { inside, type Point } from "./southTyrol"

/** Spreads `count` points inside the plot, as far from each other as a coarse grid allows. */
export function demoStationPositions(ring: Point[], count: number): Point[] {
  const xs = ring.map((p) => p[0])
  const ys = ring.map((p) => p[1])
  const [w, e, s, n] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const centre: Point = [(w + e) / 2, (s + n) / 2]
  const steps = 14
  const candidates: Point[] = []
  for (let i = 1; i < steps; i++) {
    for (let j = 1; j < steps; j++) {
      const point: Point = [w + ((e - w) * i) / steps, s + ((n - s) * j) / steps]
      // Also test a point pushed outwards, to keep stations off the plot edge.
      const outward: Point = [centre[0] + (point[0] - centre[0]) * 1.35, centre[1] + (point[1] - centre[1]) * 1.35]
      if (inside(point, ring) && inside(outward, ring)) candidates.push(point)
    }
  }
  if (candidates.length === 0) candidates.push(centre)

  const gap = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])
  const nearest = (c: Point, points: Point[]) => Math.min(...points.map((p) => gap(c, p)))
  const picked: Point[] = []
  while (picked.length < count) {
    const from = picked.length ? picked : [centre]
    picked.push(candidates.reduce((best, c) => (nearest(c, from) > nearest(best, from) ? c : best)))
  }
  return picked
}
