import { moistureLevel } from "@/lib/insights"
import { cn } from "@/lib/utils"
import { LEVEL_FILL } from "./levels"

/** Soil moisture from 0 to 100 % as a bar; the mark on it is the user's limit. */
function MoistureBar({ moisture, limit }: { moisture: number | undefined; limit: number | undefined }) {
  return (
    <span className="relative block h-3.5" aria-hidden>
      <span className="absolute inset-x-0 top-[3px] h-2 rounded-full bg-muted" />
      {moisture !== undefined && (
        <span
          className={cn("absolute top-[3px] left-0 h-2 rounded-full", LEVEL_FILL[moistureLevel(moisture)])}
          style={{ width: `${Math.min(100, Math.max(0, moisture))}%` }}
        />
      )}
      {limit !== undefined && (
        <span className="absolute top-0 h-3.5 w-0.5 bg-foreground" style={{ left: `${Math.min(100, limit)}%` }} />
      )}
    </span>
  )
}

export default MoistureBar
