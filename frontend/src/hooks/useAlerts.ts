import { queryOptions, useQuery } from "@tanstack/react-query"
import { useApiClient } from "./useApiClient"

type ApiClient = ReturnType<typeof useApiClient>

// Alerts change on the server (a station crosses a threshold), not through
// anything the user does here, so these lists refresh on their own, and a
// page that opens in between shows what is already there.
const REFRESH_MS = 60_000

export const alertKeys = {
  rules: (orchardId: string) => ["alert-rule", "list", orchardId] as const,
  events: (orchardId: string) => ["alert-event", "list", orchardId] as const,
}

// The queries behind useAlertRules and useAlertEvents, for useQueries over several orchards.
export const alertRulesQuery = (apiClient: ApiClient, orchardId: string) =>
  queryOptions({
    queryKey: alertKeys.rules(orchardId),
    queryFn: () => apiClient.getAlertRules({ params: { orchardId } }),
    refetchInterval: REFRESH_MS,
    staleTime: REFRESH_MS,
  })

export const useAlertRules = (orchardId: string) => {
  const apiClient = useApiClient()

  return useQuery(alertRulesQuery(apiClient, orchardId))
}

export const alertEventsQuery = (apiClient: ApiClient, orchardId: string) =>
  queryOptions({
    queryKey: alertKeys.events(orchardId),
    queryFn: () => apiClient.getAlertEvents({ params: { orchardId } }),
    refetchInterval: REFRESH_MS,
    staleTime: REFRESH_MS,
  })

export const useAlertEvents = (orchardId: string) => {
  const apiClient = useApiClient()

  return useQuery(alertEventsQuery(apiClient, orchardId))
}
