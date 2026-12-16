import { CloudRain } from "lucide-react"
import ComparisonChart from "@/components/ComparisonChart"
import { byWater, useFarmContext, type OrchardState } from "@/hooks/useFarm"
import { useFormat } from "@/lib/format"
import ExpandableCard from "./ExpandableCard"
import { driestStation, farmWater, rainSentence } from "./farmText"
import { Eyebrow, Headline, Loading, Page } from "./Page"
import StationWaterRows, { WaterSummary } from "./StationWaterRows"

/** One orchard in the overview: its driest station speaks for it. Opens to show every station. */
function OrchardCard({ state }: { state: OrchardState }) {
  const format = useFormat()
  const { since } = useFarmContext()
  const stations = state.orchard.stations ?? []

  return (
    <ExpandableCard
      orchard={state.orchard}
      summary={
        <>
          <WaterSummary name={state.orchard.name} detail={driestStation(state)} water={state.driest} limit={state.limit} />
          <span className="mt-2 flex items-center gap-1.5 border-t pt-2 text-[13px] text-muted-foreground">
            <CloudRain className="size-4 shrink-0 text-wet" aria-hidden />
            {rainSentence(state.rain, format)}
          </span>
        </>
      }
    >
      {stations.length > 0 && (
        <>
          <StationWaterRows stations={state.water} limit={state.limit} />
          <ComparisonChart stations={stations} metricType="soil_moisture" startTime={since} />
        </>
      )}
    </ExpandableCard>
  )
}

/** When every orchard needs water, the most urgent first. */
function Water() {
  const { farm } = useFarmContext()
  const format = useFormat()

  return (
    <Page>
      <Eyebrow>{format.longDate(Date.now())}</Eyebrow>
      {farm.some((f) => f.isPending) ? (
        <Loading />
      ) : (
        <>
          <Headline>{farmWater(farm, format)}</Headline>
          <ul className="mt-4 space-y-2.5">
            {[...farm].sort(byWater).map((state) => (
              <li key={state.orchard.id}>
                <OrchardCard state={state} />
              </li>
            ))}
          </ul>
        </>
      )}
    </Page>
  )
}

export default Water
