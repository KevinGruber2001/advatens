import { useState, type FormEvent } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useApiClient } from "@/hooks/useApiClient"
import { useOrchards } from "@/hooks/useOrchards"
import { peopleKeys } from "@/hooks/usePeople"
import { apiErrorMessage } from "@/lib/apiError"
import { ROLE_CAN, listNames, type InvitableRole, type InviteResult } from "@/lib/people"
import { Button } from "./ui/button"
import { Input } from "./ui/input"
import { Label } from "./ui/label"
import { NativeSelect } from "./ui/native-select"
import { SheetDescription, SheetHeader, SheetTitle } from "./ui/sheet"

function InviteForm({ orchardId, onDone }: { orchardId: string; onDone: () => void }) {
  const apiClient = useApiClient()
  const queryClient = useQueryClient()
  const { data: orchards } = useOrchards()
  // Only orchards you own can be shared.
  const owned = orchards?.filter((o) => o.role === "owner") ?? []

  const [email, setEmail] = useState("")
  const [role, setRole] = useState<InvitableRole>("viewer")
  const [selected, setSelected] = useState<Set<string>>(() => new Set([orchardId]))
  const [problem, setProblem] = useState<string>()
  const [result, setResult] = useState<InviteResult>()

  const nameOf = (id: string) => owned.find((o) => o.id === id)?.name ?? "an orchard"
  const allSelected = owned.length > 0 && owned.every((o) => selected.has(o.id))

  const toggle = (id: string, checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
    setProblem(undefined)
  }

  const mutation = useMutation({
    mutationFn: () =>
      apiClient.createInvites({ email: email.trim(), role, orchard_ids: owned.filter((o) => selected.has(o.id)).map((o) => o.id) }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: peopleKeys.all })
      setResult(data)
    },
    onError: (error) => setProblem(apiErrorMessage(error)),
  })

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setProblem("Enter the email address of the person you want to invite.")
      return
    }
    if (!owned.some((o) => selected.has(o.id))) {
      setProblem("Choose at least one orchard.")
      return
    }
    mutation.mutate()
  }

  if (result) {
    // The server stores and matches addresses in lowercase.
    const address = email.trim().toLowerCase()
    const invited = result.invited_orchard_ids.map(nameOf)
    const skipped = result.skipped_orchard_ids.map(nameOf)
    return (
      <>
        <SheetHeader>
          <SheetTitle>{invited.length > 0 ? "Invite saved" : "Nothing to invite"}</SheetTitle>
          <SheetDescription>
            {invited.length > 0
              ? `${address} is invited to ${listNames(invited)}.`
              : `${address} already has access to ${listNames(skipped)}.`}
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-4 pb-6 text-sm">
          {invited.length > 0 &&
            (result.email_sent ? (
              <p>We sent them an email. They get access once they sign in with that address and accept.</p>
            ) : (
              <p role="alert" className="rounded-md border border-destructive/40 px-3 py-2">
                No email could be sent. Ask them to sign in with {address}: the invite is waiting for them there.
              </p>
            ))}
          {invited.length > 0 && skipped.length > 0 && (
            <p className="text-muted-foreground">They already had access to {listNames(skipped)}.</p>
          )}
          <Button onClick={onDone}>Done</Button>
        </div>
      </>
    )
  }

  return (
    <>
      <SheetHeader>
        <SheetTitle>Invite someone</SheetTitle>
        <SheetDescription>
          They get an email and join by signing in with that address. You can take the invite back until they accept.
        </SheetDescription>
      </SheetHeader>

      <form className="flex flex-col gap-5 overflow-y-auto px-4 pb-6" onSubmit={onSubmit} noValidate>
        <div className="grid gap-2">
          <Label htmlFor="invite-email">Email address</Label>
          <Input
            id="invite-email"
            type="email"
            autoComplete="off"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value)
              setProblem(undefined)
            }}
            placeholder="name@example.com"
          />
        </div>

        <div className="grid gap-2">
          <Label htmlFor="invite-role">Role</Label>
          <NativeSelect id="invite-role" value={role} onChange={(e) => setRole(e.target.value as InvitableRole)}>
            <option value="viewer">Viewer</option>
            <option value="manager">Manager</option>
          </NativeSelect>
          <p className="text-xs text-muted-foreground">Can {ROLE_CAN[role]}.</p>
        </div>

        <fieldset className="grid gap-2">
          <div className="flex items-center justify-between">
            <legend className="text-sm font-medium">Orchards</legend>
            {owned.length > 1 && (
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto p-0"
                onClick={() => {
                  setSelected(allSelected ? new Set() : new Set(owned.map((o) => o.id)))
                  setProblem(undefined)
                }}
              >
                {allSelected ? "Clear all" : "Select all"}
              </Button>
            )}
          </div>
          <ul className="divide-y rounded-md border">
            {owned.map((orchard) => (
              <li key={orchard.id}>
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm">
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={selected.has(orchard.id)}
                    onChange={(e) => toggle(orchard.id, e.target.checked)}
                  />
                  {orchard.name}
                </label>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            Orchards you add later are not shared automatically.
          </p>
        </fieldset>

        {problem && (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}

        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "Inviting…" : "Send invite"}
        </Button>
      </form>
    </>
  )
}

export default InviteForm
