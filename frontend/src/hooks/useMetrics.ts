import { queryOptions, useQuery } from "@tanstack/react-query"
import { useApiClient } from "./useApiClient"
import type z from "zod"
import type { schemas } from "generated.api"

type MetricType = z.infer<typeof schemas.Metric>["metric_type"]
type ApiClient = ReturnType<typeof useApiClient>

// Readings arrive as hourly averages, so asking more often than this shows nothing new.
export const METRICS_FRESH_MS = 5 * 60 * 1000

// The query behind useMetrics, for useQueries when the number of stations varies.
export const metricsQuery = (
  apiClient: ApiClient,
  stationId: string,
  metricType: MetricType,
  startTime?: string,
  endTime?: string
) =>
  queryOptions({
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
    staleTime: METRICS_FRESH_MS,
  })

export const useMetrics = (
  stationId: string,
  metricType: MetricType,
  startTime?: string,
  endTime?: string
) => {
  const apiClient = useApiClient()

  return useQuery(metricsQuery(apiClient, stationId, metricType, startTime, endTime))
}
