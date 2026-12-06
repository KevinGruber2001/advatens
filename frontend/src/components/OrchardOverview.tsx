import { useParams, useNavigate } from "react-router"
import { useMutation, useQueries, useQueryClient } from "@tanstack/react-query"
import { useOrchards } from "@/hooks/useOrchards"
import { metricsQuery } from "@/hooks/useMetrics"
import { useApiClient } from "@/hooks/useApiClient"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "./ui/card"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "./ui/chart"
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts"
import { LogOut, Pencil, Trash2, TreePine } from "lucide-react"
import { i18n, type MessageDescriptor } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import { Plural, Trans } from "@lingui/react/macro"
import { useFormat } from "@/lib/format"
import { Button } from "./ui/button"
import { Sheet, SheetContent, SheetTrigger } from "./ui/sheet"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "./ui/alert-dialog"
import RenameOrchard from "./RenameOrchard"
import OrchardAlerts from "./OrchardAlerts"
import OrchardPeople from "./OrchardPeople"
import FieldTwin from "@/twin/FieldTwin"

/** Lets someone the orchard was shared with give up their access. */
function LeaveOrchard({ orchardId, orchardName }: { orchardId: string; orchardName: string }) {
  const apiClient = useApiClient()
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const mutation = useMutation({
    mutationFn: () => apiClient.leaveOrchard(undefined, { params: { orchardId } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["orchard", "list"] })
      navigate("/")
    },
  })

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="outline" size="sm">
          <LogOut className="size-4" />
          <Trans>Leave</Trans>
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            <Trans>Leave "{orchardName}"?</Trans>
          </AlertDialogTitle>
          <AlertDialogDescription>
            <Trans>
              You lose access to this orchard and your alerts for it are deleted. Its owner can invite you again.
            </Trans>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>
            <Trans>Cancel</Trans>
          </AlertDialogCancel>
          <AlertDialogAction onClick={() => mutation.mutate()}>
            <Trans>Leave</Trans>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function OrchardHeaderActions({
  orchardId,
  orchardName,
  role,
}: {
  orchardId: string
  orchardName: string
  role: "viewer" | "manager" | "owner"
}) {
  // Same rules as the server: managers may rename, only the owner may delete.
  const isOwner = role === "owner"
  const canRename = role !== "viewer"
  const apiClient = useApiClient()
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const mutation = useMutation({
    mutationFn: () => apiClient.deleteOrchard(undefined, { params: { orchardId } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["orchard", "list"] })
      navigate("/")
    },
  })

  return (
    <div className="ml-auto flex items-center gap-2">
      {!isOwner && <LeaveOrchard orchardId={orchardId} orchardName={orchardName} />}
      {canRename && (
        <Sheet>
          <SheetTrigger asChild>
            <Button variant="outline" size="sm">
              <Pencil className="size-4" />
              <Trans>Rename</Trans>
            </Button>
          </SheetTrigger>
          <SheetContent>
            <RenameOrchard orchardId={orchardId} currentName={orchardName} />
          </SheetContent>
        </Sheet>
      )}
      {isOwner && (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="outline" size="sm">
              <Trash2 className="size-4" />
              <Trans>Delete</Trans>
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                <Trans>Delete "{orchardName}"?</Trans>
              </AlertDialogTitle>
              <AlertDialogDescription>
                <Trans>This deletes the orchard and all of its stations. This can't be undone.</Trans>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>
                <Trans>Cancel</Trans>
              </AlertDialogCancel>
              <AlertDialogAction onClick={() => mutation.mutate()}>
                <Trans>Delete</Trans>
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  )
}

const STATION_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
]

const metricInfo: Record<string, { label: MessageDescriptor; unit: string; description: MessageDescriptor }> = {
  temperature: { label: msg`Temperature`, unit: "°C", description: msg`Ambient temperature across stations` },
  soil_moisture: {
    label: msg`Soil Moisture`,
    unit: "%",
    description: msg`Relative to each sensor's dry/wet calibration`,
  },
}

type Station = { id: string; name: string; device_id: string }

function ComparisonChart({
  stations,
  metricType,
}: {
  stations: Station[]
  metricType: "temperature" | "soil_moisture"
}) {
  const info = metricInfo[metricType]
  const format = useFormat()

  // Fetch metrics for each station
  const apiClient = useApiClient()
  const results = useQueries({
    queries: stations.map((s) => metricsQuery(apiClient, s.id, metricType)),
  })

  const anyLoading = results.some((r) => r.isPending)
  const allError = results.every((r) => r.isError)

  // Merge data into a single time-indexed array
  // Use the first station's timestamps as the baseline
  const baseData = results[0]?.data
  const merged = baseData?.map((point, i) => {
    const row: Record<string, unknown> = { timestamp: point.timestamp }
    results.forEach((r, idx) => {
      row[`station_${idx}`] = r.data?.[i]?.value ?? null
    })
    return row
  }) ?? []

  const chartConfig: ChartConfig = {}
  stations.forEach((s, idx) => {
    chartConfig[`station_${idx}`] = {
      label: s.name,
      color: STATION_COLORS[idx % STATION_COLORS.length],
    }
  })

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle>{i18n._(info.label)}</CardTitle>
        <CardDescription>{i18n._(info.description)}</CardDescription>
      </CardHeader>
      <CardContent className="px-2 pb-4">
        {anyLoading ? (
          <div className="h-[200px] flex items-center justify-center text-sm text-muted-foreground">
            <Trans>Loading...</Trans>
          </div>
        ) : allError ? (
          <div className="h-[200px] flex items-center justify-center text-sm text-destructive">
            <Trans>Failed to load</Trans>
          </div>
        ) : (
          <ChartContainer config={chartConfig} className="h-[200px] w-full">
            <LineChart data={merged} margin={{ left: 0, right: 8, top: 4, bottom: 0 }}>
              <CartesianGrid vertical={false} />
              <XAxis
                dataKey="timestamp"
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                tickFormatter={format.time}
                minTickGap={50}
              />
              <YAxis hide domain={["auto", "auto"]} />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    labelFormatter={(_label, payload) => {
                      const ts = payload?.[0]?.payload?.timestamp
                      if (!ts) return ""
                      return format.dateTime(ts)
                    }}
                    formatter={(value, name) => {
                      const idx = Number(String(name).replace("station_", ""))
                      const stationName = stations[idx]?.name ?? name
                      return [`${format.number(Number(value), 1)}${info.unit}`, stationName]
                    }}
                  />
                }
              />
              {stations.map((_, idx) => (
                <Line
                  key={idx}
                  dataKey={`station_${idx}`}
                  type="monotone"
                  stroke={STATION_COLORS[idx % STATION_COLORS.length]}
                  strokeWidth={2}
                  dot={false}
                  connectNulls
                />
              ))}
            </LineChart>
          </ChartContainer>
        )}
        <div className="flex flex-wrap gap-4 px-4 pt-2">
          {stations.map((s, idx) => (
            <div key={s.id} className="flex items-center gap-1.5 text-xs">
              <div
                className="size-2.5 rounded-full"
                style={{ backgroundColor: STATION_COLORS[idx % STATION_COLORS.length] }}
              />
              <span className="text-muted-foreground">{s.name}</span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

function OrchardOverview() {
  const { orchardId } = useParams<{ orchardId: string }>()
  const { data: orchards, isLoading } = useOrchards()

  const orchard = orchards?.find((o) => o.id === orchardId)

  if (isLoading) {
    return (
      <div className="p-6 text-muted-foreground">
        <Trans>Loading...</Trans>
      </div>
    )
  }

  if (!orchard) {
    return (
      <div className="p-6 text-muted-foreground">
        <Trans>Orchard not found</Trans>
      </div>
    )
  }

  const stations = orchard.stations ?? []
  const stationCount = stations.length

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex size-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <TreePine className="size-5" />
        </div>
        <div>
          <h1 className="text-xl font-semibold">{orchard.name}</h1>
          <p className="text-sm text-muted-foreground">
            <Plural value={stationCount} one="# station — last 48 hours" other="# stations — last 48 hours" />
          </p>
        </div>
        <OrchardHeaderActions orchardId={orchard.id} orchardName={orchard.name} role={orchard.role} />
      </div>

      <div className="space-y-4">
        <FieldTwin
          key={orchard.id}
          orchardId={orchard.id}
          parcel={orchard.parcel}
          plot={orchard.plot}
          canEdit={orchard.role !== "viewer"}
          stations={stations}
        />
        {stations.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-muted-foreground">
              <Trans>No stations in this orchard yet. Add one using the "Create Station" button in the sidebar.</Trans>
            </CardContent>
          </Card>
        ) : (
          <>
            <ComparisonChart stations={stations} metricType="temperature" />
            <ComparisonChart stations={stations} metricType="soil_moisture" />
          </>
        )}
      </div>

      <OrchardAlerts orchardId={orchard.id} />

      {orchard.role === "owner" && <OrchardPeople orchardId={orchard.id} />}
    </div>
  )
}

export default OrchardOverview
