import { Link, useSearchParams } from "react-router"
import { Radio } from "lucide-react"
import { t } from "@lingui/core/macro"
import { Plural, Trans } from "@lingui/react/macro"
import ForecastCredit from "@/components/ForecastCredit"
import { byFrost, byFrostForecast, farmWeather, firstFrostNight, frostIsNear, useFarmContext, type OrchardState } from "@/hooks/useFarm"
import { useFormat } from "@/lib/format"
import { cn } from "@/lib/utils"
import { frostForecastBadge, frostNightDetail, nightName } from "./farmText"
import FrostCard from "./FrostCard"
import { DETAIL, Loading, PANEL, Page, Pill, TITLE } from "./Page"
import Row from "./Row"

/** One orchard's coming nights: how cold each gets, and for how long it is at the start point. */
function NightsCard({ state }: { state: OrchardState }) {
  const format = useFormat()
  const first = firstFrostNight(state)

  return (
    <Link to={`/orchard/${state.orchard.id}`} className={cn(PANEL, "block px-4 py-3.5")}>
      <span className="flex items-center justify-between gap-3">
        <span className={cn("truncate", TITLE)}>{state.orchard.name}</span>
        <Pill tone={first?.index === 0 ? "frost" : "quiet"}>{frostForecastBadge(state, format)}</Pill>
      </span>
      {state.nights.length > 0 && (
        <span className="mt-3 grid auto-cols-fr grid-flow-col gap-2 text-center">
          {state.nights.map((night, index) => (
            <span
              key={night.start}
              className={cn("flex flex-col gap-0.5 rounded-lg px-1 py-2", night.frost ? "bg-wet/12 text-wet" : "bg-muted")}
            >
              <span className="truncate text-[11px]/4 font-medium">{nightName(night, index, format)}</span>
              <span className="text-xl/6 font-bold tabular-nums">{format.number(night.low, 1)}°</span>
              <span className="font-mono text-[11px]/4">
                {night.frost ? <Plural value={night.frost.hours} one="# hour" other="# hours" /> : "–"}
              </span>
            </span>
          ))}
        </span>
      )}
      <span className={cn("mt-2.5 block", DETAIL)}>{frostNightDetail(state, format)}</span>
    </Link>
  )
}

/**
 * Frost for the whole farm, in two views. The forecast is the default: it is
 * what a night is planned with. Live mode is switched on when it gets close:
 * what the stations measure now.
 */
function Frost() {
  const { farm } = useFarmContext()
  const format = useFormat()
  // The view is in the address, so Today can lead straight into either.
  const [params, setParams] = useSearchParams()
  const live = params.has("live")
  const near = frostIsNear(farm)
  const updated = format.time(Math.max(...farm.map((f) => f.updatedAt)))
  const starts = [...new Set(farm.map((f) => f.points.start))]
  const start = starts.length === 1 ? format.temperature(starts[0]) : undefined

  return (
    <Page eyebrow={live ? t`Updated ${updated}` : t`Weather forecast`} title={<Trans>Frost</Trans>}>
      <button
        type="button"
        aria-pressed={live}
        onClick={() => setParams(live ? {} : { live: "" }, { replace: true })}
        className={cn(PANEL, "flex w-full items-center gap-2.5 px-4 py-3 text-left", live && "border-wet/50 bg-wet/8")}
      >
        {/* Says before the switch that the stations are close to the start point. */}
        <span className={cn("size-2 shrink-0 rounded-full", live ? "animate-pulse bg-wet" : near ? "bg-wet" : "bg-muted-foreground/40")} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-sm/5 font-semibold">{live ? t`Live mode is on` : t`Start live mode`}</span>
          <span className={cn("block", DETAIL)}>
            {live ? t`What your stations measure right now` : t`See what your stations measure right now`}
          </span>
        </span>
        {live ? (
          <span className="text-xs font-semibold text-wet">
            <Trans>Stop</Trans>
          </span>
        ) : (
          <Radio className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        )}
      </button>

      {farm.some((f) => f.isPending || (!live && f.forecastPending)) ? (
        <Loading />
      ) : live ? (
        [...farm].sort(byFrost).map((state) => <FrostCard key={state.orchard.id} state={state} link />)
      ) : (
        [...farm].sort(byFrostForecast).map((state) => <NightsCard key={state.orchard.id} state={state} />)
      )}

      {start && (
        <div className={PANEL}>
          <Row to="/settings" title={t`Alert start point: ${start}`} />
        </div>
      )}
      {!live && <ForecastCredit source={farmWeather(farm)?.forecastSource} />}
    </Page>
  )
}

export default Frost
