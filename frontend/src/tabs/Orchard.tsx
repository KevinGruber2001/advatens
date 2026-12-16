import { Link, useParams } from "react-router"
import { Plus } from "lucide-react"
import { plural, t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import CreateStation from "@/components/CreateStation"
import OrchardActions from "@/components/OrchardActions"
import OrchardAlerts from "@/components/OrchardAlerts"
import OrchardPeople from "@/components/OrchardPeople"
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { useFarmContext, type StationWater } from "@/hooks/useFarm"
import { useFormat } from "@/lib/format"
import { cn } from "@/lib/utils"
import FieldTwin from "@/twin/FieldTwin"
import { timeLeft, waterEmpty } from "./farmText"
import FrostCard from "./FrostCard"
import { levelText } from "./levels"
import MoistureBar from "./MoistureBar"
import { ACTION, DETAIL, PANEL, Page, Section } from "./Page"
import Row from "./Row"

/** A station's soil moisture and how long it lasts; leads to the station. */
function WaterRow({ water, limit }: { water: StationWater; limit: number | undefined }) {
  const format = useFormat()
  const moisture = water.moisture === undefined ? undefined : format.percent(water.moisture)
  const left = timeLeft(water.daysLeft)

  return (
    <Link to={`/station/${water.station.id}`} className="block px-4 py-3">
      <span className="flex items-baseline justify-between gap-3">
        <span className="truncate text-sm/5 font-semibold">{water.station.name}</span>
        <span className={cn("shrink-0 font-mono text-xs tracking-tight", levelText(water.moisture))}>
          {moisture === undefined ? t`No readings yet` : left ? t`${moisture} · ${left}` : moisture}
        </span>
      </span>
      <span className="mt-1.5 block">
        <MoistureBar moisture={water.moisture} limit={limit} />
      </span>
    </Link>
  )
}

/**
 * One orchard: its twin, what its stations say about water and frost, and
 * everything that is set up for it: alerts, people and stations. Every card
 * about an orchard, on any tab, leads here; from here the stations lead on.
 */
function Orchard() {
  const { orchardId } = useParams<{ orchardId: string }>()
  const { farm } = useFarmContext()
  const format = useFormat()
  const state = farm.find((f) => f.orchard.id === orchardId)

  if (!state) {
    return (
      <Page back="/" eyebrow=" " title={<Trans>Orchard not found</Trans>}>
        {null}
      </Page>
    )
  }

  const { orchard } = state
  const stations = orchard.stations ?? []
  const count = stations.length
  const canEdit = orchard.role !== "viewer"
  const area = orchard.plot?.area ? `${format.number(orchard.plot.area / 10000, 2)} ha` : undefined
  const limit = state.limit === undefined ? undefined : format.percent(state.limit)

  return (
    <Page
      back="/"
      eyebrow={
        area
          ? plural(count, { one: `# station · ${area}`, other: `# stations · ${area}` })
          : plural(count, { one: "# station", other: "# stations" })
      }
      title={orchard.name}
    >
      <FieldTwin
        key={orchard.id}
        orchardId={orchard.id}
        parcel={orchard.parcel}
        plot={orchard.plot}
        canEdit={canEdit}
        stations={stations}
        readings={Object.fromEntries(
          state.water.map(({ station, moisture }) => [
            station.id,
            { moisture, temperature: state.temperatures.find((own) => own.station.id === station.id)?.reading?.value },
          ])
        )}
      />

      <Section title={<Trans>Water</Trans>} action={limit && <span className={DETAIL}>{t`Limit ${limit}`}</span>}>
        {state.isPending ? (
          <Skeleton className="h-24 w-full rounded-xl" />
        ) : count === 0 ? (
          <p className={cn(PANEL, "px-4 py-3 text-sm text-muted-foreground")}>{waterEmpty(state)}</p>
        ) : (
          <ul className={cn(PANEL, "divide-y")}>
            {state.water.map((water) => (
              <li key={water.station.id}>
                <WaterRow water={water} limit={state.limit} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={<Trans>Frost</Trans>}>
        {state.isPending ? <Skeleton className="h-28 w-full rounded-xl" /> : <FrostCard state={state} />}
      </Section>

      <OrchardAlerts orchardId={orchard.id} />

      {orchard.role === "owner" && <OrchardPeople orchardId={orchard.id} />}

      <Section
        title={t`Stations (${count})`}
        action={
          canEdit && (
            <Sheet>
              <SheetTrigger className={ACTION}>
                <Plus className="size-3.5" aria-hidden />
                <Trans>Create Station</Trans>
              </SheetTrigger>
              <SheetContent>
                <CreateStation />
              </SheetContent>
            </Sheet>
          )
        }
      >
        {count > 0 && (
          <ul className={cn(PANEL, "divide-y")}>
            {stations.map((station) => (
              <li key={station.id}>
                <Row
                  to={`/station/${station.id}`}
                  title={station.name}
                  detail={!station.location && <Trans>No location set</Trans>}
                />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <OrchardActions orchardId={orchard.id} orchardName={orchard.name} role={orchard.role} />
    </Page>
  )
}

export default Orchard
