import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { UserMinus, UserPlus, X } from "lucide-react"
import { useApiClient } from "@/hooks/useApiClient"
import { peopleKeys, useOrchardPeople } from "@/hooks/usePeople"
import { apiErrorMessage } from "@/lib/apiError"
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

  const who = member.name ?? member.email ?? "Unknown user"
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
        <Badge variant="secondary">Owner</Badge>
      ) : (
        <div className="ml-auto flex items-center gap-1">
          <NativeSelect
            className="w-28"
            aria-label={`Role of ${who}`}
            value={member.role}
            disabled={changeRole.isPending}
            onChange={(e) => changeRole.mutate(e.target.value as InvitableRole)}
          >
            <option value="viewer">{ROLE_LABELS.viewer}</option>
            <option value="manager">{ROLE_LABELS.manager}</option>
          </NativeSelect>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`Remove ${who}`} title="Remove">
                <UserMinus />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Remove {who}?</AlertDialogTitle>
                <AlertDialogDescription>
                  They lose access to this orchard and their alerts for it are deleted. You can invite them again
                  later.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={() => remove.mutate()}>Remove</AlertDialogAction>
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

  const revoke = useMutation({
    mutationFn: () => apiClient.revokeOrchardInvite(undefined, { params: { orchardId, inviteId: invite.id } }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: peopleKeys.orchard(orchardId) }),
  })

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
      <div className="min-w-0 flex-1 basis-48">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="truncate font-medium">{invite.email}</span>
          <Badge variant="outline">Invited</Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          Not accepted yet · as {ROLE_LABELS[invite.role].toLowerCase()} · invited{" "}
          {new Date(invite.created_at).toLocaleDateString([], { month: "short", day: "numeric" })}
        </p>
      </div>
      <Button
        variant="ghost"
        size="sm"
        className="ml-auto"
        disabled={revoke.isPending}
        onClick={() => revoke.mutate()}
        title="Take this invite back"
      >
        <X />
        Revoke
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
        <CardTitle>People</CardTitle>
        <CardDescription>Who has access to this orchard. Only you, the owner, can change this.</CardDescription>
      </CardHeader>
      <CardContent>
        {isPending ? (
          <Skeleton className="h-10 w-full" />
        ) : isError ? (
          <p className="text-sm text-destructive">The people with access could not be loaded.</p>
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
          Invite someone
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
