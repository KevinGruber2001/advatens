import { queryOptions, useQuery } from "@tanstack/react-query"
import { useApiClient } from "./useApiClient"

type ApiClient = ReturnType<typeof useApiClient>

// The query behind useForecast, for useQueries over several orchards.
export const forecastQuery = (apiClient: ApiClient, orchardId: string) =>
  queryOptions({
    queryKey: ["forecast", orchardId],
    queryFn: () => apiClient.getOrchardForecast({ params: { orchardId } }),
    // The server fetches a new one every 3 hours at most.
    staleTime: 15 * 60 * 1000,
  })

// The forecast is one per orchard: its stations lie too close together to differ.
export const useForecast = (orchardId: string) => {
  const apiClient = useApiClient()

  return useQuery(forecastQuery(apiClient, orchardId))
}
