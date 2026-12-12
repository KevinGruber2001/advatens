import { useQuery } from "@tanstack/react-query"
import { useApiClient } from "./useApiClient"

// The forecast is one per orchard: its stations lie too close together to differ.
export const useForecast = (orchardId: string) => {
  const apiClient = useApiClient()

  return useQuery({
    queryKey: ["forecast", orchardId],
    queryFn: () => apiClient.getOrchardForecast({ params: { orchardId } }),
    // The server fetches a new one every 3 hours at most.
    staleTime: 15 * 60 * 1000,
  })
}
