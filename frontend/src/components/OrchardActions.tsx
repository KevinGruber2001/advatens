import { useNavigate } from "react-router"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useApiClient } from "@/hooks/useApiClient"
import { Trans } from "@lingui/react/macro"
import { cn } from "@/lib/utils"
import { PANEL } from "@/tabs/Page"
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

const BUTTON = "h-11 rounded-xl px-3 text-[13px] font-semibold"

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
        <button type="button" className={cn(PANEL, BUTTON)}>
          <Trans>Leave orchard</Trans>
        </button>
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
    <div className="grid auto-cols-fr grid-flow-col gap-2 pt-2">
      {!isOwner && <LeaveOrchard orchardId={orchardId} orchardName={orchardName} />}
      {canRename && (
        <Sheet>
          <SheetTrigger asChild>
            <button type="button" className={cn(PANEL, BUTTON)}>
              <Trans>Rename orchard</Trans>
            </button>
          </SheetTrigger>
          <SheetContent>
            <RenameOrchard orchardId={orchardId} currentName={orchardName} />
          </SheetContent>
        </Sheet>
      )}
      {isOwner && (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <button type="button" className={cn(BUTTON, "bg-destructive/12 text-destructive")}>
              <Trans>Delete orchard</Trans>
            </button>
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
