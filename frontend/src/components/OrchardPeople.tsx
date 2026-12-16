import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Plus, UserMinus, X } from "lucide-react"
import { Select, Trans, useLingui } from "@lingui/react/macro"
import { useApiClient } from "@/hooks/useApiClient"
import { peopleKeys, useOrchardPeople } from "@/hooks/usePeople"
import { apiErrorMessage } from "@/lib/apiError"
import { useFormat } from "@/lib/format"
import { ROLE_LABELS, type InvitableRole, type OrchardInvite, type OrchardMember } from "@/lib/people"
import { cn } from "@/lib/utils"
import { ACTION, DETAIL, PANEL, Pill, Section } from "@/tabs/Page"
import { Button } from "./ui/button"
import { NativeSelect } from "./ui/native-select"
import { Sheet, SheetContent } from "./ui/sheet"
import { Skeleton } from "./ui/skeleton"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "./ui/alert-dialog"
import InviteForm from "./InviteForm"

function MemberRow({ orchardId, member }: { orchardId: string; member: OrchardMember }) {
  const apiClient = useApiClient()
  const queryClient = useQueryClient()
  const { i18n, t } = useLingui()
  const refresh = () => queryClient.invalidateQueries({ queryKey: peopleKeys.orchard(orchardId) })
  const params = { orchardId, userId: member.user_id }

  const changeRole = useMutation({
    mutationFn: (role: InvitableRole) => apiClient.updateOrchardMember({ role }, { params }),
    onSettled: refresh,
  })
  const remove = useMutation({
    mutationFn: () => apiClient.removeOrchardMember(undefined, { params }),
    onSettled: refresh,
  })

  const who = member.name ?? member.email ?? t`Unknown user`
  const problem = changeRole.error ?? remove.error

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
      <div className="min-w-0 flex-1 basis-40">
        <p className="truncate text-sm/5 font-semibold">{who}</p>
        {member.name && member.email && <p className={cn("truncate", DETAIL)}>{member.email}</p>}
        {problem && (
          <p role="alert" className="text-sm text-destructive">
            {apiErrorMessage(problem)}
          </p>
        )}
      </div>

      {member.role === "owner" ? (
        <Pill tone="quiet">{i18n._(ROLE_LABELS.owner)}</Pill>
      ) : (
        <div className="ml-auto flex items-center gap-1">
          <NativeSelect
            className="h-8 w-28 px-2 text-sm"
            aria-label={t`Role of ${who}`}
            value={member.role}
            disabled={changeRole.isPending}
            onChange={(e) => changeRole.mutate(e.target.value as InvitableRole)}
          >
            <option value="viewer">{i18n._(ROLE_LABELS.viewer)}</option>
            <option value="manager">{i18n._(ROLE_LABELS.manager)}</option>
          </NativeSelect>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={t`Remove ${who}`} title={t`Remove`}>
                <UserMinus />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  <Trans>Remove {who}?</Trans>
                </AlertDialogTitle>
                <AlertDialogDescription>
                  <Trans>
                    They lose access to this orchard and their alerts for it are deleted. You can invite them again
                    later.
                  </Trans>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>
                  <Trans>Cancel</Trans>
                </AlertDialogCancel>
                <AlertDialogAction onClick={() => remove.mutate()}>
                  <Trans>Remove</Trans>
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      )}
    </li>
  )
}

function InviteRow({ orchardId, invite }: { orchardId: string; invite: OrchardInvite }) {
  const apiClient = useApiClient()
  const queryClient = useQueryClient()
  const { t } = useLingui()
  const format = useFormat()
  const role = invite.role
  const invitedOn = format.day(invite.created_at)

  const revoke = useMutation({
    mutationFn: () => apiClient.revokeOrchardInvite(undefined, { params: { orchardId, inviteId: invite.id } }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: peopleKeys.orchard(orchardId) }),
  })

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
      <div className="min-w-0 flex-1 basis-40">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="truncate text-sm/5 font-semibold">{invite.email}</span>
          <Pill tone="quiet">
            <Trans>Invited</Trans>
          </Pill>
        </div>
        <p className={DETAIL}>
          <Trans>
            Not accepted yet · as <Select value={role} _manager="manager" other="viewer" /> · invited {invitedOn}
          </Trans>
        </p>
      </div>
      <Button
        variant="ghost"
        size="sm"
        className="ml-auto"
        disabled={revoke.isPending}
        onClick={() => revoke.mutate()}
        title={t`Take this invite back`}
      >
        <X />
        <Trans>Revoke</Trans>
      </Button>
    </li>
  )
}

/** Who has access to an orchard. Shown to its owner only. */
function OrchardPeople({ orchardId }: { orchardId: string }) {
  const { data: people, isPending, isError } = useOrchardPeople(orchardId)
  const [inviting, setInviting] = useState(false)

  return (
    <Section
      title={<Trans>People</Trans>}
      action={
        <button type="button" className={ACTION} onClick={() => setInviting(true)}>
          <Plus className="size-3.5" aria-hidden />
          <Trans>Invite</Trans>
        </button>
      }
    >
      {isPending ? (
        <Skeleton className="h-20 w-full rounded-xl" />
      ) : isError ? (
        <p className={cn(PANEL, "px-4 py-3 text-sm text-destructive")}>
          <Trans>The people with access could not be loaded.</Trans>
        </p>
      ) : (
        <ul className={cn(PANEL, "divide-y")}>
          {people.members.map((member) => (
            <MemberRow key={member.user_id} orchardId={orchardId} member={member} />
          ))}
          {people.invites.map((invite) => (
            <InviteRow key={invite.id} orchardId={orchardId} invite={invite} />
          ))}
        </ul>
      )}

      <Sheet open={inviting} onOpenChange={setInviting}>
        <SheetContent>
          {inviting && <InviteForm orchardId={orchardId} onDone={() => setInviting(false)} />}
        </SheetContent>
      </Sheet>
    </Section>
  )
}

export default OrchardPeople
