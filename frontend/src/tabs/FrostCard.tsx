import { Link } from "react-router"
import { CloudMoon } from "lucide-react"
import { t } from "@lingui/core/macro"
import type { OrchardState } from "@/hooks/useFarm"
import { useFormat } from "@/lib/format"
import { cn } from "@/lib/utils"
import { frostBadge, frostDetail, frostForecast, frostTrend } from "./farmText"
import { DETAIL, PANEL, Pill, TITLE } from "./Page"

const PILL = { start: "frost", ready: "warn", safe: "good", unknown: "quiet" } as const

/**
 * What an orchard's stations measure right now: the coldest one, where it is
 * heading, and what the forecast says about the night. With `link` it carries
 * the orchard's name and leads to it; the orchard's own page shows it without.
 */
function FrostCard({ state, link = false }: { state: OrchardState; link?: boolean }) {
  const { orchard, frost } = state
  const format = useFormat()
  const direction = frostTrend(frost.perHour, format)
  const hour = frost.since === undefined ? undefined : format.time(frost.since)
  // At the start point the card itself says so, not only its pill.
  const surface = cn(PANEL, "block px-4 py-3.5", frost.state === "start" && "border-wet/50 bg-wet/8")

  const content = (
    <>
      {link && (
        <span className="mb-2 flex items-center justify-between gap-3">
          <span className={cn("truncate", TITLE)}>{orchard.name}</span>
          <Pill tone={PILL[frost.state]}>{frostBadge(frost.state)}</Pill>
        </span>
      )}
      <span className="flex items-end justify-between gap-3">
        <span className="text-[28px]/8 font-bold tracking-tight tabular-nums">
          {frost.temperature === undefined ? "–" : format.temperature(frost.temperature)}
        </span>
        <span className="flex flex-col items-end font-mono text-xs/[18px] tracking-tight">
          {direction && <span>{direction}</span>}
          {hour && <span className="text-muted-foreground">{t`Hour from ${hour}`}</span>}
        </span>
      </span>
      <span className={cn("mt-1.5 block", DETAIL)}>{frostDetail(state, format)}</span>
      <span className={cn("mt-2 flex items-start gap-1.5 border-t pt-2", DETAIL)}>
        <CloudMoon className="mt-px size-4 shrink-0 text-wet" aria-hidden />
        {frostForecast(state, format)}
      </span>
    </>
  )

  return link ? (
    <Link to={`/orchard/${orchard.id}`} className={surface}>
      {content}
    </Link>
  ) : (
    <div className={surface}>{content}</div>
  )
}

export default FrostCard
