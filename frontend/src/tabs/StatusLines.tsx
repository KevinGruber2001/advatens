import { Droplet, Snowflake } from "lucide-react"
import type { OrchardState } from "@/hooks/useFarm"
import { useFormat } from "@/lib/format"
import { cn } from "@/lib/utils"
import { forecastShort, frostBadge, waterShort } from "./farmText"
import { levelText } from "./levels"
import { DETAIL } from "./Page"

/** An orchard in two lines: its coldest station and its water now, then what the forecast brings. */
function StatusLines({ state }: { state: OrchardState }) {
  const format = useFormat()
  const { frost } = state
  const frostTone = frost.state === "start" ? "text-wet" : frost.state === "ready" ? "text-dry" : "text-muted-foreground"

  return (
    <>
      <span className="flex flex-wrap items-center gap-x-3 text-[13px]/5">
        <span className="flex items-center gap-1">
          <Snowflake className={cn("size-3.5 shrink-0", frostTone)} aria-hidden />
          {frost.temperature === undefined ? frostBadge(frost.state) : format.temperature(frost.temperature)}
        </span>
        <span className="flex min-w-0 items-center gap-1">
          <Droplet className={cn("size-3.5 shrink-0", levelText(state.driest?.moisture))} aria-hidden />
          <span className="truncate">{waterShort(state, format)}</span>
        </span>
      </span>
      <span className={cn("block truncate", DETAIL)}>{forecastShort(state, format)}</span>
    </>
  )
}

export default StatusLines
