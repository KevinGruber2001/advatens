import { useMutation, useQueryClient } from "@tanstack/react-query"
import { MailPlus } from "lucide-react"
import { useApiClient } from "@/hooks/useApiClient"
import { peopleKeys, useMyInvites } from "@/hooks/usePeople"
import { apiErrorMessage } from "@/lib/apiError"
import { ROLE_LABELS } from "@/lib/people"
import { Button } from "./ui/button"

/** Shows the invites waiting for the signed-in user, on every page. */
function InviteBanner() {
  const apiClient = useApiClient()
  const queryClient = useQueryClient()
  const { data: invites } = useMyInvites()

  const answer = useMutation({
    mutationFn: (accept: boolean) => {
      const body = { orchard_ids: (invites ?? []).map((invite) => invite.orchard_id) }
      return accept ? apiClient.acceptMyInvites(body) : apiClient.declineMyInvites(body)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: peopleKeys.myInvites })
      queryClient.invalidateQueries({ queryKey: ["orchard", "list"] })
    },
  })

  if (!invites || invites.length === 0) return null
  const several = invites.length > 1

  return (
    <section aria-label="Invitations" className="mb-4 rounded-lg border bg-muted/40 p-4">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <MailPlus className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1 basis-64">
          <p className="font-medium">
            You are invited to {several ? `${invites.length} orchards` : "an orchard"}
          </p>
          <ul className="mt-1 space-y-0.5 text-sm text-muted-foreground">
            {invites.map((invite) => (
              <li key={invite.orchard_id}>
                <span className="font-medium text-foreground">{invite.orchard_name}</span> as{" "}
                {ROLE_LABELS[invite.role].toLowerCase()}
                {invite.invited_by ? `, from ${invite.invited_by}` : ""}
              </li>
            ))}
          </ul>
          {answer.isError && (
            <p role="alert" className="mt-2 text-sm text-destructive">
              {apiErrorMessage(answer.error)}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <Button size="sm" disabled={answer.isPending} onClick={() => answer.mutate(true)}>
            {several ? "Accept all" : "Accept"}
          </Button>
          <Button variant="outline" size="sm" disabled={answer.isPending} onClick={() => answer.mutate(false)}>
            {several ? "Decline all" : "Decline"}
          </Button>
        </div>
      </div>
    </section>
  )
}

export default InviteBanner
