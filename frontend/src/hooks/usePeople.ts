import { useQuery } from "@tanstack/react-query"
import { useApiClient } from "./useApiClient"

export const peopleKeys = {
  all: ["orchard-people"] as const,
  orchard: (orchardId: string) => ["orchard-people", orchardId] as const,
  myInvites: ["my-invites"] as const,
}

/** Members and pending invites of an orchard. Only its owner may ask. */
export const useOrchardPeople = (orchardId: string) => {
  const apiClient = useApiClient()

  return useQuery({
    queryKey: peopleKeys.orchard(orchardId),
    queryFn: () => apiClient.getOrchardPeople({ params: { orchardId } }),
  })
}

/** The invites waiting for the signed-in user. */
export const useMyInvites = () => {
  const apiClient = useApiClient()

  return useQuery({
    queryKey: peopleKeys.myInvites,
    queryFn: () => apiClient.getMyInvites(),
    // Asked on every page of the app; an invite showing up a minute late is fine.
    staleTime: 60_000,
  })
}
