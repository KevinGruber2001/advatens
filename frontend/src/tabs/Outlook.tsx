import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import ForecastCredit from "@/components/ForecastCredit"
import { byFrostForecast, farmWeather, useFarmContext } from "@/hooks/useFarm"
import { useFormat } from "@/lib/format"
import { cn } from "@/lib/utils"
import RainChart from "./charts/RainChart"
import TemperatureChart from "./charts/TemperatureChart"
import { farmWater, nightName, rainBrief } from "./farmText"
import { DETAIL, Legend, Loading, PANEL, Page, TITLE } from "./Page"
import Row from "./Row"

/**
 * What the coming days bring: the forecast temperature of every orchard with
 * its coldest night, the rain, and the way on to where the soil is heading.
 */
function Outlook() {
  const { farm } = useFarmContext()
  const format = useFormat()
  const forecast = farm.filter((f) => f.forecast.length > 0)
  const weather = farmWeather(farm)
  const rain = weather && rainBrief(weather.rain, format)
  const starts = [...new Set(forecast.map((f) => f.points.start))]
  const start = starts.length === 1 ? format.temperature(starts[0]) : undefined

  return (
    <Page eyebrow={<Trans>Next 3 days</Trans>} title={<Trans>Outlook</Trans>}>
      {farm.some((f) => f.isPending || f.forecastPending) ? (
        <Loading />
      ) : (
        <>
          <section className={cn(PANEL, "pt-3.5")}>
            <div className="space-y-2 px-4 pb-2">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className={TITLE}>
                  <Trans>Temperature</Trans>
                </h2>
                <span className={cn(DETAIL, "text-wet")}>{start ? t`Start point ${start}` : t`Start point`}</span>
              </div>
              <Legend items={forecast.map((f) => ({ name: f.orchard.name, color: f.color }))} />
            </div>
            {forecast.length === 0 ? (
              <p className="px-4 pb-3.5 text-sm text-muted-foreground">
                <Trans>No forecast yet</Trans>
              </p>
            ) : (
              <>
                <div className="px-1 pb-2">
                  <TemperatureChart farm={forecast} />
                </div>
                <ul className="divide-y border-t">
                  {[...forecast].sort(byFrostForecast).map((state) => {
                    // The night that matters: the coldest one.
                    const coldest = state.nights.reduce((a, b) => (b.low < a.low ? b : a), state.nights[0])
                    if (!coldest) return null
                    const name = state.orchard.name
                    const night = nightName(coldest, state.nights.indexOf(coldest), format)
                    return (
                      <li key={state.orchard.id}>
                        <Row
                          to={`/orchard/${state.orchard.id}`}
                          className="min-h-11 py-2"
                          lead={<span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: state.color }} aria-hidden />}
                          title={<span className="block truncate text-[13px] font-medium">{t`${name} · ${night}`}</span>}
                          value={
                            <span className={cn("font-mono text-xs font-semibold tracking-tight", coldest.frost ? "text-wet" : "text-muted-foreground")}>
                              {format.temperature(coldest.low)}
                            </span>
                          }
                        />
                      </li>
                    )
                  })}
                </ul>
              </>
            )}
          </section>

          <section className={cn(PANEL, "py-3.5")}>
            <div className="flex items-baseline justify-between gap-3 px-4">
              <h2 className={TITLE}>
                <Trans>Rain</Trans>
              </h2>
              {rain && <span className={cn(DETAIL, "text-wet")}>{rain}</span>}
            </div>
            {weather && rain ? (
              <div className="px-1 pt-2">
                <RainChart hours={weather.forecast} />
              </div>
            ) : (
              <p className="px-4 pt-1 text-sm text-muted-foreground">
                <Trans>No rain is forecast for the next three days.</Trans>
              </p>
            )}
          </section>

          <div className={PANEL}>
            <Row to="/water" title={<Trans>Soil moisture trend</Trans>} detail={farmWater(farm, format)} />
          </div>

          <ForecastCredit source={weather?.forecastSource} />
        </>
      )}
    </Page>
  )
}

export default Outlook
