import { CloudMoon, Droplet, Snowflake } from "lucide-react"
import type { OrchardState } from "@/hooks/useFarm"
import { useFormat } from "@/lib/format"
import { cn } from "@/lib/utils"
import { forecastShort, frostShort, waterShort } from "./farmText"
import { levelText } from "./levels"

/** An orchard in three lines: water, frost now, and what the forecast brings. */
function StatusLines({ state }: { state: OrchardState }) {
  const format = useFormat()
  const frostTone =
    state.frost.state === "start" ? "text-wet" : state.frost.state === "ready" ? "text-dry" : "text-muted-foreground"
  const line = "flex items-center gap-1.5 text-[13px]/[18px]"

  return (
    <span className="flex flex-col gap-0.5">
      <span className={line}>
        <Droplet className={cn("size-3.5 shrink-0", levelText(state.driest?.moisture))} aria-hidden />
        <span className="truncate">{waterShort(state, format)}</span>
      </span>
      <span className={line}>
        <Snowflake className={cn("size-3.5 shrink-0", frostTone)} aria-hidden />
        <span className="truncate">{frostShort(state, format)}</span>
      </span>
      <span className={cn(line, "text-muted-foreground")}>
        <CloudMoon className="size-3.5 shrink-0" aria-hidden />
        <span className="truncate">{forecastShort(state, format)}</span>
      </span>
    </span>
  )
}

export default StatusLines
