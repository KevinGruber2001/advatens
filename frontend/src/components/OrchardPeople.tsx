import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { UserMinus, UserPlus, X } from "lucide-react"
import { Select, Trans, useLingui } from "@lingui/react/macro"
import { useApiClient } from "@/hooks/useApiClient"
import { peopleKeys, useOrchardPeople } from "@/hooks/usePeople"
import { apiErrorMessage } from "@/lib/apiError"
import { useFormat } from "@/lib/format"
import { ROLE_LABELS, type InvitableRole, type OrchardInvite, type OrchardMember } from "@/lib/people"
import { Badge } from "./ui/badge"
import { Button } from "./ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card"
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
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
      <div className="min-w-0 flex-1 basis-48">
        <p className="truncate font-medium">{who}</p>
        {member.name && member.email && <p className="truncate text-sm text-muted-foreground">{member.email}</p>}
        {problem && (
          <p role="alert" className="text-sm text-destructive">
            {apiErrorMessage(problem)}
          </p>
        )}
      </div>

      {member.role === "owner" ? (
        <Badge variant="secondary">{i18n._(ROLE_LABELS.owner)}</Badge>
      ) : (
        <div className="ml-auto flex items-center gap-1">
          <NativeSelect
            className="w-28"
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
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
      <div className="min-w-0 flex-1 basis-48">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="truncate font-medium">{invite.email}</span>
          <Badge variant="outline">
            <Trans>Invited</Trans>
          </Badge>
        </div>
        <p className="text-sm text-muted-foreground">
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
    <Card>
      <CardHeader>
        <CardTitle>
          <Trans>People</Trans>
        </CardTitle>
        <CardDescription>
          <Trans>Who has access to this orchard. Only you, the owner, can change this.</Trans>
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isPending ? (
          <Skeleton className="h-10 w-full" />
        ) : isError ? (
          <p className="text-sm text-destructive">
            <Trans>The people with access could not be loaded.</Trans>
          </p>
        ) : (
          <ul className="divide-y">
            {people.members.map((member) => (
              <MemberRow key={member.user_id} orchardId={orchardId} member={member} />
            ))}
            {people.invites.map((invite) => (
              <InviteRow key={invite.id} orchardId={orchardId} invite={invite} />
            ))}
          </ul>
        )}

        <Button size="sm" className="mt-4" onClick={() => setInviting(true)}>
          <UserPlus />
          <Trans>Invite someone</Trans>
        </Button>
      </CardContent>

      <Sheet open={inviting} onOpenChange={setInviting}>
        <SheetContent>
          {inviting && <InviteForm orchardId={orchardId} onDone={() => setInviting(false)} />}
        </SheetContent>
      </Sheet>
    </Card>
  )
}

export default OrchardPeople
