import { Link } from "react-router"
import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { byWater, farmWeather, useFarmContext, type OrchardState } from "@/hooks/useFarm"
import { useFormat } from "@/lib/format"
import { cn } from "@/lib/utils"
import SoilChart from "./charts/SoilChart"
import { rainBrief, timeLeft, trend, waterEmpty } from "./farmText"
import { levelText } from "./levels"
import MoistureBar from "./MoistureBar"
import { DETAIL, Legend, Loading, PANEL, Page, TITLE } from "./Page"

/** One orchard: its driest station speaks for it. Leads to the orchard, where every station is. */
function OrchardCard({ state }: { state: OrchardState }) {
  const format = useFormat()
  const { orchard, driest } = state
  const rain = rainBrief(state.rain, format)

  return (
    <Link to={`/orchard/${orchard.id}`} className={cn(PANEL, "block px-4 py-3.5")}>
      <span className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          <span className={cn("block truncate", TITLE)}>{orchard.name}</span>
          <span className="block truncate text-[13px]/5 text-muted-foreground">
            {driest?.station.name ?? waterEmpty(state)}
          </span>
        </span>
        {driest?.moisture !== undefined && (
          <span className="shrink-0 text-right">
            <span className="block text-xl/6 font-bold tabular-nums">{format.percent(driest.moisture)}</span>
            <span className={cn("block font-mono text-xs/[18px] tracking-tight", levelText(driest.moisture))}>{timeLeft(driest.daysLeft)}</span>
          </span>
        )}
      </span>
      {driest && (
        <>
          <span className="mt-2 block">
            <MoistureBar moisture={driest.moisture} limit={state.limit} />
          </span>
          <span className="mt-1.5 flex justify-between gap-3">
            <span className={DETAIL}>{trend(driest, format)}</span>
            {rain && <span className={cn(DETAIL, "text-wet")}>{rain}</span>}
          </span>
        </>
      )}
    </Link>
  )
}

/** When every orchard needs water: where the soil is heading, then the orchards, the most urgent first. */
function Water() {
  const { farm } = useFarmContext()
  const format = useFormat()
  const measured = farm.filter((f) => f.driest)
  const limits = [...new Set(farm.flatMap((f) => f.limit ?? []))]
  const limit = limits.length === 1 ? format.percent(limits[0]) : undefined

  return (
    <Page eyebrow={<Trans>Soil moisture</Trans>} title={<Trans>Water</Trans>}>
      {farm.some((f) => f.isPending) ? (
        <Loading />
      ) : (
        <>
          {measured.length > 0 && (
            <section className={cn(PANEL, "pt-3.5 pb-3")}>
              <div className="space-y-2 px-4 pb-2">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className={TITLE}>
                    <Trans>Soil moisture forecast</Trans>
                  </h2>
                  {limit && <span className={DETAIL}>{t`Limit ${limit}`}</span>}
                </div>
                <Legend items={measured.map((f) => ({ name: f.orchard.name, color: f.color }))} />
              </div>
              <div className="px-1">
                <SoilChart farm={farm} rain={farmWeather(farm)?.rain ?? { total: 0 }} now={Date.now()} />
              </div>
              <p className="px-4 pt-2 text-xs/[18px] text-muted-foreground">
                <Trans>
                  Dashed is where each orchard's driest station is heading at its current pace. Forecast rain is not
                  counted in.
                </Trans>
              </p>
            </section>
          )}
          {[...farm].sort(byWater).map((state) => (
            <OrchardCard key={state.orchard.id} state={state} />
          ))}
        </>
      )}
    </Page>
  )
}

export default Water
