import { Link } from "react-router"
import { BellRing, ChevronRight, CloudMoon, CloudRain, Droplet, Snowflake, type LucideIcon } from "lucide-react"
import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { byFrost, farmWeather, useFarmContext, waterIsSoon, type OrchardState } from "@/hooks/useFarm"
import { useFormat, type Format } from "@/lib/format"
import { frostNear } from "@/lib/insights"
import TwinThumb from "@/twin/TwinThumb"
import { driestStation, farmFrost, frostDetail, needsWater, rainSentence } from "./farmText"
import { Eyebrow, Headline, Loading, Page, Section } from "./Page"
import Row, { RowIcon, type Tone } from "./Row"
import StatusLines from "./StatusLines"

type Action = {
  key: string
  /** What kind of thing it is, the most pressing kind first; `order` ranks within a kind. */
  rank: number
  order: number
  icon: LucideIcon
  tone: Tone
  title: string
  detail: string
  to: string
}

// The readings already speak for these on the Water and Frost tabs, so their alerts are not listed again.
const SAID_BY_READINGS = ["temperature", "soil_moisture"]

/** Everything on the farm that wants a decision, the most pressing first. */
function actions(farm: OrchardState[], format: Format): Action[] {
  const list: Action[] = []
  for (const state of farm) {
    const { orchard, frost, driest } = state
    const id = orchard.id
    const name = orchard.name
    const tonight = state.nights[0]?.frost
    const live = frostNear(frost.state)

    if (live) {
      list.push({
        key: `frost-${id}`,
        rank: frost.state === "start" ? 0 : 1,
        order: frost.temperature ?? 0,
        icon: Snowflake,
        tone: "frost",
        title: farmFrost([state]),
        detail: frostDetail(state, format),
        to: "/frost?live",
      })
    }

    if (driest?.daysLeft !== undefined && waterIsSoon(state)) {
      list.push({
        key: `water-${id}`,
        rank: driest.daysLeft < 1 ? 2 : 4,
        order: driest.daysLeft,
        icon: Droplet,
        tone: "warn",
        title: needsWater(name, driest.daysLeft, format),
        detail: driestStation(state),
        to: "/water",
      })
    }

    if (!live && tonight) {
      const from = format.time(tonight.from)
      const low = format.temperature(state.nights[0].low)
      const lowAt = format.time(state.nights[0].lowAt)
      list.push({
        key: `forecast-${id}`,
        rank: 3,
        order: tonight.from,
        icon: CloudMoon,
        tone: "frost",
        title: t`Frost is forecast at ${name} from about ${from}`,
        detail: t`Down to ${low} around ${lowAt}`,
        to: "/frost",
      })
    }

    for (const event of state.firing) {
      if (event.metric_type && SAID_BY_READINGS.includes(event.metric_type)) continue
      const rule = event.rule_name
      const station = event.station_name
      list.push({
        key: event.id,
        rank: 5,
        order: 0,
        icon: BellRing,
        tone: "warn",
        title: t`${rule} at ${station}`,
        detail: name,
        to: `/station/${event.station_id}`,
      })
    }
  }

  const rain = farmWeather(farm)?.rain
  if (rain?.total) {
    list.push({
      key: "rain",
      rank: 6,
      order: 0,
      icon: CloudRain,
      tone: "quiet",
      title: t`Rain is coming`,
      detail: rainSentence(rain, format),
      to: "/outlook",
    })
  }
  return list.sort((a, b) => a.rank - b.rank || a.order - b.order)
}

/**
 * The farm as a briefing. First what needs a decision, across all orchards
 * and both jobs, then every orchard with its twin at a glance.
 */
function Today() {
  const { farm } = useFarmContext()
  const format = useFormat()
  const todo = actions(farm, format)

  return (
    <Page>
      <Eyebrow>{format.longDate(Date.now())}</Eyebrow>
      {farm.some((f) => f.isPending) ? (
        <Loading />
      ) : (
        <>
          {/* The headline is the list's first line: they cannot name different things. */}
          <Headline>{todo[0]?.title ?? t`Nothing needs you right now`}</Headline>
          {todo.length > 0 && (
            <ul className="mt-4 border-b">
              {todo.map(({ key, icon, tone, title, detail, to }) => (
                <li key={key}>
                  <Row to={to} className="border-t" lead={<RowIcon icon={icon} tone={tone} />} title={title} detail={detail} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <div className="mt-6">
        <Section title={<Trans>Orchards</Trans>}>
          <ul className="space-y-2.5">
            {[...farm].sort(byFrost).map((state) => (
              <li key={state.orchard.id}>
                <Link to={`/orchard/${state.orchard.id}`} className="flex items-center gap-3.5 rounded-2xl bg-card p-3">
                  <TwinThumb orchard={state.orchard} water={state.water} className="size-[84px]" />
                  <span className="min-w-0 flex-1">
                    <span className="mb-1 block truncate text-[15px] font-semibold">{state.orchard.name}</span>
                    {!state.isPending && <StatusLines state={state} />}
                  </span>
                  <ChevronRight className="size-[18px] shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </Page>
  )
}

export default Today
