import { MapPin } from "lucide-react"
import type { Orchard, StationWater } from "@/hooks/useFarm"
import { cn } from "@/lib/utils"
import { ACCENT, moistureColor } from "./colors"
import { imageUrl, toMercator, type Point } from "./southTyrol"

/** Pixels asked of the map server: enough for a thumbnail on a dense screen. */
const PIXELS = 240
/** Room around the plot, as a share of its longer side. */
const MARGIN = 0.12

/**
 * The orchard's twin at the size of a thumbnail: its aerial photo, outline and
 * stations, coloured by their soil moisture. An orchard without a parcel shows a placeholder.
 */
function TwinThumb({ orchard, water, className }: { orchard: Orchard; water: StationWater[]; className?: string }) {
  const ring = orchard.plot?.outline.map(toMercator)
  const box = cn("relative shrink-0 overflow-hidden rounded-xl bg-[#060a10]", className)
  if (!ring) {
    return (
      <span className={cn(box, "flex items-center justify-center text-white/40")}>
        <MapPin className="size-5" aria-hidden />
      </span>
    )
  }

  const xs = ring.map((p) => p[0])
  const ys = ring.map((p) => p[1])
  const half = (Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2) * (1 + 2 * MARGIN)
  const centerX = (Math.min(...xs) + Math.max(...xs)) / 2
  const centerY = (Math.min(...ys) + Math.max(...ys)) / 2
  const rect = { minX: centerX - half, maxX: centerX + half, minY: centerY - half, maxY: centerY + half }
  // Into a 100 by 100 drawing, north up.
  const place = ([x, y]: Point) => [((x - rect.minX) / (2 * half)) * 100, ((rect.maxY - y) / (2 * half)) * 100]
  const path = `M${ring.map((p) => place(p).map((v) => v.toFixed(1)).join(" ")).join("L")}Z`

  return (
    <span className={box}>
      <img src={imageUrl("photo", rect, PIXELS, PIXELS)} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full" aria-hidden>
        <path d={`M0 0H100V100H0Z${path}`} fillRule="evenodd" fill="#04080f" fillOpacity="0.45" />
        <path d={path} fill="none" stroke={ACCENT} strokeWidth="2.5" strokeLinejoin="round" />
        {water.map(({ station, moisture }) => {
          if (!station.location) return null
          const [x, y] = place(toMercator([station.location.longitude, station.location.latitude]))
          return <circle key={station.id} cx={x} cy={y} r="5.5" fill={moistureColor(moisture)} stroke="#0c110e" strokeWidth="2" />
        })}
      </svg>
    </span>
  )
}

export default TwinThumb
