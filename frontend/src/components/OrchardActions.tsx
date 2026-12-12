import { useNavigate } from "react-router"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useApiClient } from "@/hooks/useApiClient"
import { LogOut, Pencil, Trash2 } from "lucide-react"
import { Trans } from "@lingui/react/macro"
import { Button } from "./ui/button"
import { Sheet, SheetContent, SheetTrigger } from "./ui/sheet"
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
import RenameOrchard from "./RenameOrchard"

/** Lets someone the orchard was shared with give up their access. */
function LeaveOrchard({ orchardId, orchardName }: { orchardId: string; orchardName: string }) {
  const apiClient = useApiClient()
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const mutation = useMutation({
    mutationFn: () => apiClient.leaveOrchard(undefined, { params: { orchardId } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["orchard", "list"] })
      navigate("/")
    },
  })

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="outline" size="sm">
          <LogOut className="size-4" />
          <Trans>Leave</Trans>
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            <Trans>Leave "{orchardName}"?</Trans>
          </AlertDialogTitle>
          <AlertDialogDescription>
            <Trans>
              You lose access to this orchard and your alerts for it are deleted. Its owner can invite you again.
            </Trans>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>
            <Trans>Cancel</Trans>
          </AlertDialogCancel>
          <AlertDialogAction onClick={() => mutation.mutate()}>
            <Trans>Leave</Trans>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** What a member may do to the orchard itself: leave it, rename it, delete it. */
function OrchardActions({
  orchardId,
  orchardName,
  role,
}: {
  orchardId: string
  orchardName: string
  role: "viewer" | "manager" | "owner"
}) {
  // Same rules as the server: managers may rename, only the owner may delete.
  const isOwner = role === "owner"
  const canRename = role !== "viewer"
  const apiClient = useApiClient()
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const mutation = useMutation({
    mutationFn: () => apiClient.deleteOrchard(undefined, { params: { orchardId } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["orchard", "list"] })
      navigate("/")
    },
  })

  return (
    <div className="flex flex-wrap items-center gap-2">
      {!isOwner && <LeaveOrchard orchardId={orchardId} orchardName={orchardName} />}
      {canRename && (
        <Sheet>
          <SheetTrigger asChild>
            <Button variant="outline" size="sm">
              <Pencil className="size-4" />
              <Trans>Rename</Trans>
            </Button>
          </SheetTrigger>
          <SheetContent>
            <RenameOrchard orchardId={orchardId} currentName={orchardName} />
          </SheetContent>
        </Sheet>
      )}
      {isOwner && (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="outline" size="sm">
              <Trash2 className="size-4" />
              <Trans>Delete</Trans>
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                <Trans>Delete "{orchardName}"?</Trans>
              </AlertDialogTitle>
              <AlertDialogDescription>
                <Trans>This deletes the orchard and all of its stations. This can't be undone.</Trans>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>
                <Trans>Cancel</Trans>
              </AlertDialogCancel>
              <AlertDialogAction onClick={() => mutation.mutate()}>
                <Trans>Delete</Trans>
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  )
}

export default OrchardActions
