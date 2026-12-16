import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Mail } from "lucide-react"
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
    <section aria-label={t`Invitations`} className="rounded-xl bg-primary/15 p-4">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-3">
        <Mail className="mt-0.5 size-[18px] shrink-0 text-primary" aria-hidden />
        <div className="min-w-0 flex-1 basis-64">
          <p className="text-[15px]/5 font-semibold">
            <Plural
              value={count}
              one="You are invited to an orchard"
              other="You are invited to # orchards"
            />
          </p>
          <ul className="mt-1 space-y-0.5 text-[13px]/5">
            {invites.map((invite) => {
              const orchardName = invite.orchard_name
              const role = invite.role
              const inviter = invite.invited_by
              return (
                <li key={invite.orchard_id}>
                  {inviter ? (
                    <Trans>
                      <span className="font-semibold">{orchardName}</span> as{" "}
                      <Select value={role} _manager="manager" other="viewer" />, from {inviter}
                    </Trans>
                  ) : (
                    <Trans>
                      <span className="font-semibold">{orchardName}</span> as{" "}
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
        <div className="flex w-full gap-2">
          <Button size="sm" disabled={answer.isPending} onClick={() => answer.mutate(true)}>
            {several ? t`Accept all` : t`Accept`}
          </Button>
          <Button variant="outline" size="sm" className="bg-card" disabled={answer.isPending} onClick={() => answer.mutate(false)}>
            {several ? t`Decline all` : t`Decline`}
          </Button>
        </div>
      </div>
    </section>
  )
}

export default InviteBanner
