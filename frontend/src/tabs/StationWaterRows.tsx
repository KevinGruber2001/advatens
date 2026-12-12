import { Link } from "react-router"
import type { StationWater } from "@/hooks/useFarm"
import { useFormat } from "@/lib/format"
import { cn } from "@/lib/utils"
import { stationTrend, timeLeft } from "./farmText"
import { levelText } from "./levels"
import MoistureBar from "./MoistureBar"

/** A station's or an orchard's soil moisture: its name, how long it lasts, the bar, and where it is heading. */
export function WaterSummary({ name, detail, water, limit }: { name: string; detail?: string; water: StationWater | undefined; limit: number | undefined }) {
  const format = useFormat()
  const left = timeLeft(water?.daysLeft)

  return (
    <>
      <span className="flex items-baseline justify-between gap-3">
        <span className="truncate text-[15px] font-semibold">{name}</span>
        {left && <span className={cn("shrink-0 text-[13px] font-semibold", levelText(water?.moisture))}>{left}</span>}
      </span>
      {detail && <span className="mt-0.5 text-[13px] text-muted-foreground">{detail}</span>}
      {water && (
        <>
          <span className="mt-2 block">
            <MoistureBar moisture={water.moisture} limit={limit} />
          </span>
          <span className="mt-1.5 block text-[13px] text-muted-foreground">{stationTrend(water, format)}</span>
        </>
      )}
    </>
  )
}

/** Every station of an orchard with its soil moisture and how long it lasts; each leads to the station. */
function StationWaterRows({ stations, limit }: { stations: StationWater[]; limit: number | undefined }) {
  return (
    <ul className="divide-y rounded-2xl bg-card">
      {stations.map((row) => (
        <li key={row.station.id}>
          <Link to={`/station/${row.station.id}`} className="block px-4 py-3">
            <WaterSummary name={row.station.name} water={row} limit={limit} />
          </Link>
        </li>
      ))}
    </ul>
  )
}

export default StationWaterRows
