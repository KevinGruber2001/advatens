import { CloudMoon } from "lucide-react"
import { t } from "@lingui/core/macro"
import ComparisonChart from "@/components/ComparisonChart"
import { useFarmContext, type OrchardState } from "@/hooks/useFarm"
import { useFormat } from "@/lib/format"
import { cn } from "@/lib/utils"
import ExpandableCard, { CARD } from "./ExpandableCard"
import { frostBadge, frostDetail, frostForecast, frostTrend } from "./farmText"
import { Pill } from "./Page"
import Row from "./Row"

const PILL = { start: "solid", ready: "warn", safe: "good", unknown: "quiet" } as const

/** What is behind an orchard's one number: each station's temperature, and the last two days. */
function Stations({ state }: { state: OrchardState }) {
  const format = useFormat()
  const { since } = useFarmContext()
  const stations = state.orchard.stations ?? []
  if (stations.length === 0) return null

  return (
    <>
      <ul className="divide-y rounded-2xl bg-card">
        {state.temperatures.map(({ station, reading }) => {
          const hour = reading && format.time(reading.timestamp)
          return (
            <li key={station.id}>
              <Row
                to={`/station/${station.id}`}
                className="px-4"
                title={station.name}
                detail={hour ? t`Hour from ${hour}` : t`No readings yet`}
                value={
                  <span className="shrink-0 font-display text-lg font-semibold tabular-nums">
                    {reading ? format.temperature(reading.value) : "–"}
                  </span>
                }
              />
            </li>
          )
        })}
      </ul>
      <ComparisonChart stations={stations} metricType="temperature" startTime={since} />
    </>
  )
}

/**
 * What an orchard's stations measure right now: the coldest one, where it is
 * heading, and what the forecast says about the night. `expandable` lets a tap
 * open the stations behind it.
 */
function FrostCard({ state, expandable = false }: { state: OrchardState; expandable?: boolean }) {
  const { orchard, frost } = state
  const format = useFormat()
  const urgent = frost.state === "start"
  // On the blue card every text is the card's own dark colour; elsewhere the second line is quieter.
  const quiet = urgent ? "" : "text-muted-foreground"
  const surface = urgent ? "bg-wet text-background" : undefined
  const direction = frostTrend(frost.perHour, format)
  const hour = frost.since === undefined ? undefined : format.time(frost.since)

  const summary = (
    <>
      <span className="flex items-center justify-between gap-3">
        <span className="truncate text-[15px] font-semibold">{orchard.name}</span>
        <Pill tone={PILL[frost.state]}>{frostBadge(frost.state)}</Pill>
      </span>
      <span className="mt-2 flex items-end justify-between gap-3">
        <span className="font-display text-[32px]/9 font-semibold tabular-nums">
          {frost.temperature === undefined ? "–" : format.temperature(frost.temperature)}
        </span>
        <span className={cn("flex flex-col items-end text-[13px]/[18px]", quiet)}>
          {direction && <span>{direction}</span>}
          {hour && <span>{t`Hour from ${hour}`}</span>}
        </span>
      </span>
      <span className={cn("mt-1.5 text-[13px]/[18px]", quiet)}>{frostDetail(state, format)}</span>
      <span
        className={cn(
          "mt-2 flex items-start gap-1.5 border-t pt-2 text-[13px]/[18px]",
          urgent ? "border-background/20" : "text-muted-foreground"
        )}
      >
        <CloudMoon className={cn("mt-px size-4 shrink-0", !urgent && "text-wet")} aria-hidden />
        {frostForecast(state, format)}
      </span>
    </>
  )

  if (!expandable) return <div className={cn(CARD, surface)}>{summary}</div>
  return (
    <ExpandableCard orchard={orchard} className={surface} summary={summary}>
      <Stations state={state} />
    </ExpandableCard>
  )
}

export default FrostCard
