import type { ReactNode } from "react"
import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import ForecastCredit from "@/components/ForecastCredit"
import { byFrostForecast, byWater, farmWeather, useFarmContext } from "@/hooks/useFarm"
import { useFormat } from "@/lib/format"
import { cn } from "@/lib/utils"
import RainChart from "./charts/RainChart"
import SoilChart from "./charts/SoilChart"
import TemperatureChart from "./charts/TemperatureChart"
import { driestStation, nightName, outlookHeadline, rainSentence, timeLeft } from "./farmText"
import { levelText } from "./levels"
import { Eyebrow, Headline, Loading, Page, Section } from "./Page"
import Row from "./Row"

function Empty({ children }: { children: ReactNode }) {
  return <p className="px-4 pb-3 text-sm text-muted-foreground">{children}</p>
}

/** The dot that says which line of the chart above is this orchard's. */
function Swatch({ color }: { color: string }) {
  return <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden />
}

/**
 * What the coming days bring, as curves: the forecast temperature and rain,
 * and where the soil is heading. One line per orchard, so they can be compared;
 * the rows under a chart name its lines and lead to the orchards.
 */
function Outlook() {
  const { farm } = useFarmContext()
  const format = useFormat()
  const now = Date.now()
  const forecast = farm.filter((f) => f.forecast.length > 0)
  const weather = farmWeather(farm)
  const rain = weather?.rain ?? { total: 0 }

  return (
    <Page>
      <Eyebrow>
        <Trans>The next three days · weather forecast and soil trend</Trans>
      </Eyebrow>
      {farm.some((f) => f.isPending || f.forecastPending) ? (
        <Loading />
      ) : (
        <>
          <Headline>{outlookHeadline(farm, rain, format)}</Headline>

          <div className="mt-6 space-y-6">
            <Section card title={<Trans>Temperature</Trans>}>
              {forecast.length === 0 ? (
                <Empty>
                  <Trans>No forecast yet</Trans>
                </Empty>
              ) : (
                <>
                  <div className="px-1 pb-2">
                    <TemperatureChart farm={forecast} />
                  </div>
                  {[...forecast].sort(byFrostForecast).map((state) => {
                    // The night that matters: the coldest one.
                    const coldest = state.nights.reduce((a, b) => (b.low < a.low ? b : a), state.nights[0])
                    return (
                      <Row
                        key={state.orchard.id}
                        to={`/orchard/${state.orchard.id}`}
                        className="border-t px-4"
                        lead={<Swatch color={state.color} />}
                        title={state.orchard.name}
                        detail={coldest && nightName(coldest, state.nights.indexOf(coldest), format)}
                        value={
                          coldest && (
                            <span className={cn("shrink-0 text-[13px] font-semibold", coldest.frost ? "text-wet" : "text-muted-foreground")}>
                              {format.temperature(coldest.low)}
                            </span>
                          )
                        }
                      />
                    )
                  })}
                </>
              )}
            </Section>

            <Section card title={<Trans>Rain</Trans>}>
              <p className="px-4 pb-3 text-[15px]/5 font-semibold">{rainSentence(rain, format)}</p>
              {weather && rain.total > 0 && (
                <div className="px-1 pb-3">
                  <RainChart hours={weather.forecast} />
                </div>
              )}
            </Section>

            <Section card title={<Trans>Soil moisture</Trans>}>
              {!farm.some((f) => f.driest) ? (
                <Empty>
                  <Trans>No soil moisture readings yet</Trans>
                </Empty>
              ) : (
                <>
                  <div className="px-1">
                    <SoilChart farm={farm} rain={rain} now={now} />
                  </div>
                  <p className="px-4 py-3 text-[13px]/[18px] text-muted-foreground">
                    <Trans>
                      Dashed is where each orchard's driest station is heading at its current pace. Forecast rain is not
                      counted in.
                    </Trans>
                  </p>
                  {[...farm].sort(byWater).map((state) => (
                    <Row
                      key={state.orchard.id}
                      to={`/orchard/${state.orchard.id}`}
                      className="border-t px-4"
                      lead={<Swatch color={state.color} />}
                      title={state.orchard.name}
                      detail={driestStation(state)}
                      value={
                        state.driest && (
                          <span className={cn("shrink-0 text-[13px] font-semibold", levelText(state.driest.moisture))}>
                            {timeLeft(state.driest.daysLeft) ?? t`Steady`}
                          </span>
                        )
                      }
                    />
                  ))}
                </>
              )}
            </Section>
          </div>

          <ForecastCredit source={weather?.forecastSource} className="mt-4" />
        </>
      )}
    </Page>
  )
}

export default Outlook
