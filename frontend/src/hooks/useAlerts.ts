import { useQuery } from "@tanstack/react-query"
import { useApiClient } from "./useApiClient"

// Alerts change on the server (a station crosses a threshold), not through
// anything the user does here, so these lists refresh on their own.
const REFRESH_MS = 60_000

export const alertKeys = {
  rules: (orchardId: string) => ["alert-rule", "list", orchardId] as const,
  events: (orchardId: string) => ["alert-event", "list", orchardId] as const,
}

export const useAlertRules = (orchardId: string) => {
  const apiClient = useApiClient()

  return useQuery({
    queryKey: alertKeys.rules(orchardId),
    queryFn: () => apiClient.getAlertRules({ params: { orchardId } }),
    refetchInterval: REFRESH_MS,
  })
}

export const useAlertEvents = (orchardId: string) => {
  const apiClient = useApiClient()

  return useQuery({
    queryKey: alertKeys.events(orchardId),
    queryFn: () => apiClient.getAlertEvents({ params: { orchardId } }),
    refetchInterval: REFRESH_MS,
  })
}
