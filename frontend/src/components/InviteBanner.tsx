import { useMutation, useQueryClient } from "@tanstack/react-query"
import { MailPlus } from "lucide-react"
import { Plural, Select, Trans, useLingui } from "@lingui/react/macro"
import { useApiClient } from "@/hooks/useApiClient"
import { peopleKeys, useMyInvites } from "@/hooks/usePeople"
import { apiErrorMessage } from "@/lib/apiError"
import { Button } from "./ui/button"

/** Shows the invites waiting for the signed-in user. The Settings tab carries a dot while there are any. */
function InviteBanner() {
  const apiClient = useApiClient()
  const queryClient = useQueryClient()
  const { data: invites } = useMyInvites()
  const { t } = useLingui()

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
  const count = invites.length
  const several = count > 1

  return (
    <section aria-label={t`Invitations`} className="rounded-2xl border bg-card p-4">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <MailPlus className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1 basis-64">
          <p className="font-medium">
            <Plural
              value={count}
              one="You are invited to an orchard"
              other="You are invited to # orchards"
            />
          </p>
          <ul className="mt-1 space-y-0.5 text-sm text-muted-foreground">
            {invites.map((invite) => {
              const orchardName = invite.orchard_name
              const role = invite.role
              const inviter = invite.invited_by
              return (
                <li key={invite.orchard_id}>
                  {inviter ? (
                    <Trans>
                      <span className="font-medium text-foreground">{orchardName}</span> as{" "}
                      <Select value={role} _manager="manager" other="viewer" />, from {inviter}
                    </Trans>
                  ) : (
                    <Trans>
                      <span className="font-medium text-foreground">{orchardName}</span> as{" "}
                      <Select value={role} _manager="manager" other="viewer" />
                    </Trans>
                  )}
                </li>
              )
            })}
          </ul>
          {answer.isError && (
            <p role="alert" className="mt-2 text-sm text-destructive">
              {apiErrorMessage(answer.error)}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <Button size="sm" disabled={answer.isPending} onClick={() => answer.mutate(true)}>
            {several ? t`Accept all` : t`Accept`}
          </Button>
          <Button variant="outline" size="sm" disabled={answer.isPending} onClick={() => answer.mutate(false)}>
            {several ? t`Decline all` : t`Decline`}
          </Button>
        </div>
      </div>
    </section>
  )
}

export default InviteBanner
