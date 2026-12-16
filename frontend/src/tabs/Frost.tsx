import { useSearchParams } from "react-router"
import { ChevronRight, Radio } from "lucide-react"
import { t } from "@lingui/core/macro"
import { Plural, Trans } from "@lingui/react/macro"
import ForecastCredit from "@/components/ForecastCredit"
import { byFrost, byFrostForecast, farmWeather, firstFrostNight, frostIsNear, useFarmContext, type OrchardState } from "@/hooks/useFarm"
import { useFormat } from "@/lib/format"
import { cn } from "@/lib/utils"
import TemperatureChart from "./charts/TemperatureChart"
import ExpandableCard from "./ExpandableCard"
import { farmFrost, farmFrostForecast, frostForecastBadge, frostNightDetail, nightName } from "./farmText"
import FrostCard from "./FrostCard"
import { Eyebrow, Headline, Loading, Page, Pill } from "./Page"
import Row from "./Row"

/** One orchard's coming nights: how cold each gets, and for how long it is at the start point. */
function NightsCard({ state }: { state: OrchardState }) {
  const format = useFormat()

  return (
    <ExpandableCard
      orchard={state.orchard}
      summary={
        <>
          <span className="flex items-center justify-between gap-3">
            <span className="truncate text-[15px] font-semibold">{state.orchard.name}</span>
            <Pill tone={firstFrostNight(state) ? "frost" : "good"}>{frostForecastBadge(state, format)}</Pill>
          </span>
          {state.nights.length > 0 && (
            <span className="mt-3 grid auto-cols-fr grid-flow-col gap-2 text-center">
              {state.nights.map((night, index) => (
                <span key={night.start} className="flex flex-col items-center gap-1">
                  <span className="text-xs/4 text-muted-foreground">{nightName(night, index, format)}</span>
                  <span
                    className={cn(
                      "w-full rounded-xl py-1.5 font-display text-xl font-semibold tabular-nums",
                      night.frost ? "bg-wet text-background" : "bg-muted"
                    )}
                  >
                    {format.number(night.low, 1)}°
                  </span>
                  <span className={cn("text-xs/4", night.frost ? "text-wet" : "text-muted-foreground")}>
                    {night.frost ? <Plural value={night.frost.hours} one="# hour" other="# hours" /> : "–"}
                  </span>
                </span>
              ))}
            </span>
          )}
          <span className="mt-2.5 text-[13px]/[18px] text-muted-foreground">{frostNightDetail(state, format)}</span>
        </>
      }
    >
      {state.forecast.length > 0 && (
        <div className="rounded-2xl bg-card px-1 py-3">
          <TemperatureChart farm={[state]} />
        </div>
      )}
    </ExpandableCard>
  )
}

/** The default view: what the weather forecast says about the coming nights, for planning them. */
function Forecast({ farm, onLive }: { farm: OrchardState[]; onLive: () => void }) {
  const format = useFormat()
  // What the stations measure already, when it is more urgent than any forecast.
  const closest = [...farm].sort(byFrost)[0]
  const urgent = closest?.frost.state === "start"
  const reading = closest?.frost.temperature === undefined ? undefined : format.temperature(closest.frost.temperature)

  if (farm.some((f) => f.isPending || f.forecastPending)) return <Loading />
  return (
    <>
      <Headline>{farmFrostForecast(farm, format)}</Headline>
      {frostIsNear(farm) && reading !== undefined && (
        <button
          type="button"
          onClick={onLive}
          className={cn(
            "mt-4 flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left",
            urgent ? "bg-wet text-background" : "bg-dry/15"
          )}
        >
          <Radio className={cn("size-5 shrink-0", !urgent && "text-dry")} aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px]/5 font-semibold">{farmFrost(farm)}</span>
            <span className={cn("block text-[13px]/[18px]", !urgent && "text-muted-foreground")}>
              {t`Your stations measure ${reading} there right now. See it live.`}
            </span>
          </span>
          <ChevronRight className="size-[18px] shrink-0" aria-hidden />
        </button>
      )}
      <ul className="mt-4 space-y-2.5">
        {[...farm].sort(byFrostForecast).map((state) => (
          <li key={state.orchard.id}>
            <NightsCard state={state} />
          </li>
        ))}
      </ul>
      <ForecastCredit source={farmWeather(farm)?.forecastSource} className="mt-4" />
    </>
  )
}

/** What the stations measure right now: the view for a frost night. */
function Live({ farm }: { farm: OrchardState[] }) {
  if (farm.some((f) => f.isPending)) return <Loading />
  return (
    <>
      <Headline>{farmFrost(farm)}</Headline>
      <ul className="mt-4 space-y-2.5">
        {[...farm].sort(byFrost).map((state) => (
          <li key={state.orchard.id}>
            <FrostCard state={state} expandable />
          </li>
        ))}
      </ul>
    </>
  )
}

/**
 * Frost for the whole farm, in two views. The forecast is the default: it is
 * what a night is planned with. Live is switched on when it gets close: what
 * the stations measure now.
 */
function Frost() {
  const { farm } = useFarmContext()
  const format = useFormat()
  // The view is in the address, so Today can lead straight into either.
  const [params, setParams] = useSearchParams()
  const live = params.has("live")
  const show = (next: boolean) => setParams(next ? { live: "" } : {}, { replace: true })
  const updated = format.time(Math.max(...farm.map((f) => f.updatedAt)))

  const tab = (selected: boolean) =>
    cn(
      "flex h-10 flex-1 items-center justify-center gap-2 rounded-full text-sm font-semibold",
      selected ? "bg-primary text-primary-foreground" : "text-muted-foreground"
    )

  return (
    <Page>
      <div role="group" aria-label={t`View`} className="mb-5 flex rounded-full bg-card p-1">
        <button type="button" aria-pressed={!live} onClick={() => show(false)} className={tab(!live)}>
          <Trans>Forecast</Trans>
        </button>
        <button type="button" aria-pressed={live} onClick={() => show(true)} className={tab(live)}>
          {/* Says before the switch that the stations are close to the start point. */}
          {!live && frostIsNear(farm) && <span className="size-2 rounded-full bg-wet" aria-hidden />}
          <Trans>Live</Trans>
        </button>
      </div>

      <Eyebrow>{live ? t`What your stations measure · updated ${updated}` : t`Weather forecast · the coming nights`}</Eyebrow>
      {live ? <Live farm={farm} /> : <Forecast farm={farm} onLive={() => show(true)} />}

      <Row to="/settings" className="mt-2" title={<Trans>Your start point is the lowest of your temperature alerts</Trans>} />
    </Page>
  )
}

export default Frost
