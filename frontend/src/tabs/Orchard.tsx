import { useNavigate, useParams } from "react-router"
import { BellRing, ChevronLeft } from "lucide-react"
import { Plural, Trans } from "@lingui/react/macro"
import ForecastCard from "@/components/ForecastCard"
import { Skeleton } from "@/components/ui/skeleton"
import { useFarmContext } from "@/hooks/useFarm"
import { useFormat } from "@/lib/format"
import FieldTwin from "@/twin/FieldTwin"
import { orchardWater, rainSentence } from "./farmText"
import FrostCard from "./FrostCard"
import { Section } from "./Page"
import Row, { RowIcon } from "./Row"
import StationWaterRows from "./StationWaterRows"

/**
 * One orchard: its twin, and under it everything the tabs know about it. Every
 * card about an orchard, on any tab, leads here; from here the stations lead on.
 */
function Orchard() {
  const { orchardId } = useParams<{ orchardId: string }>()
  const { farm } = useFarmContext()
  const navigate = useNavigate()
  const format = useFormat()
  const state = farm.find((f) => f.orchard.id === orchardId)

  if (!state) {
    return (
      <div className="p-6 text-center text-muted-foreground">
        <Trans>Orchard not found</Trans>
      </div>
    )
  }

  const { orchard } = state
  const stations = orchard.stations ?? []
  const stationCount = stations.length
  const water = orchardWater(state, format)
  const name = orchard.name

  return (
    <div className="mx-auto w-full max-w-5xl md:p-6">
      <div className="relative">
        {/* Floats on the picture on a phone; sits above it where there is room. */}
        <button
          type="button"
          onClick={() => (window.history.length > 1 ? navigate(-1) : navigate("/"))}
          className="absolute top-3 left-3 z-10 flex h-11 items-center gap-1 rounded-full bg-card pr-4 pl-2.5 text-[15px] font-semibold shadow-lg shadow-black/30 md:static md:mb-4 md:shadow-none"
        >
          <ChevronLeft className="size-5" aria-hidden />
          <Trans>Back</Trans>
        </button>
        <FieldTwin
          key={orchard.id}
          className="max-md:rounded-none max-md:border-x-0 max-md:border-t-0"
          orchardId={orchard.id}
          parcel={orchard.parcel}
          plot={orchard.plot}
          canEdit={orchard.role !== "viewer"}
          stations={stations}
          readings={Object.fromEntries(
            state.water.map(({ station, moisture }) => [
              station.id,
              { moisture, temperature: state.temperatures.find((own) => own.station.id === station.id)?.reading?.value },
            ])
          )}
        />
      </div>

      <div className="space-y-6 px-5 pt-4 pb-6 md:px-0">
        <header>
          <h1 className="font-display text-[26px]/[30px] font-semibold">{name}</h1>
          <p className="mt-1 text-[13px] text-muted-foreground">
            <Plural value={stationCount} one="# station" other="# stations" />
          </p>
        </header>

        <Section title={<Trans>Water</Trans>}>
          {state.isPending ? (
            <Skeleton className="h-24 w-full rounded-2xl" />
          ) : (
            <>
              <p className="font-display text-xl/6 font-semibold text-balance">{water.headline}</p>
              <p className="mt-1.5 mb-3 text-sm/5 text-muted-foreground">
                {water.body} {rainSentence(state.rain, format)}
              </p>
              {stations.length > 0 && <StationWaterRows stations={state.water} limit={state.limit} />}
            </>
          )}
        </Section>

        <Section title={<Trans>Frost</Trans>}>
          {state.isPending ? <Skeleton className="h-36 w-full rounded-2xl" /> : <FrostCard state={state} />}
        </Section>

        <ForecastCard orchardId={orchard.id} hasLocation={!!orchard.plot || stations.some((s) => s.location)} />

        {state.firing.length > 0 && (
          <Section title={<Trans>Firing alerts</Trans>}>
            <ul className="divide-y rounded-2xl bg-card">
              {state.firing.map((event) => (
                <li key={event.id}>
                  <Row
                    to={`/station/${event.station_id}`}
                    className="px-4"
                    lead={<RowIcon icon={BellRing} tone="warn" />}
                    title={event.rule_name}
                    detail={event.station_name}
                  />
                </li>
              ))}
            </ul>
          </Section>
        )}

        <Row
          to={`/settings/${orchard.id}`}
          className="rounded-2xl bg-card px-4"
          title={<Trans>Alerts, people and stations of {name}</Trans>}
        />
      </div>
    </div>
  )
}

export default Orchard
