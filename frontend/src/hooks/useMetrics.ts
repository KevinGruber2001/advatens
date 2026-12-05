import { useCallback } from "react"
import { useQueries, useQuery, type UseQueryResult } from "@tanstack/react-query"
import { useApiClient } from "./useApiClient"
import type z from "zod"
import type { schemas } from "generated.api"

type Metric = z.infer<typeof schemas.Metric>
type MetricType = Metric["metric_type"]

export const useMetrics = (
  stationId: string,
  metricType: MetricType,
  startTime?: string,
  endTime?: string
) => {
  const apiClient = useApiClient()

  return useQuery({
    queryKey: ["metric", "list", stationId, metricType, startTime, endTime],
    queryFn: () =>
      apiClient.getMetrics({
        queries: {
          station_id: stationId,
          metric_type: metricType,
          start_time: startTime,
          end_time: endTime,
        },
      }),
  })
}

export type LatestReading = { value: number; timestamp: string }

// Most recent reading per station, for views that compare stations at a
// glance (e.g. the orchard map). Shares its cache entries with useMetrics.
export const useLatestMetricValues = (stationIds: string[], metricType: MetricType) => {
  const apiClient = useApiClient()

  // Stable identity lets TanStack Query memoise the combined result, so
  // consumers only see a new object when a reading actually changed.
  const combine = useCallback(
    (results: UseQueryResult<Metric[]>[]) => {
      // The API returns readings oldest first.
      const latest: Record<string, LatestReading | undefined> = {}
      results.forEach((result, i) => {
        const last = result.data?.[result.data.length - 1]
        latest[stationIds[i]] = last && { value: last.value, timestamp: last.timestamp }
      })
      return { latest, isPending: results.some((r) => r.isPending) }
    },
    [stationIds]
  )

  return useQueries({
    queries: stationIds.map((stationId) => ({
      queryKey: ["metric", "list", stationId, metricType, undefined, undefined],
      queryFn: (): Promise<Metric[]> =>
        apiClient.getMetrics({
          queries: { station_id: stationId, metric_type: metricType },
        }),
    })),
    combine,
  })
}
