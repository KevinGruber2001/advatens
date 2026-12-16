import { useState } from "react"
import { Link } from "react-router"
import { Check, ChevronDown, Plus } from "lucide-react"
import { Trans } from "@lingui/react/macro"
import CreateOrchard from "@/components/CreateOrchard"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Sheet, SheetContent } from "@/components/ui/sheet"
import type { Orchard } from "@/hooks/useFarm"

/** The pill that names the orchard Settings is about, and switches to another one. */
function OrchardSwitcher({ orchards, orchard }: { orchards: Orchard[]; orchard: Orchard }) {
  const [creating, setCreating] = useState(false)

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger className="mt-3 flex h-11 max-w-full items-center gap-2 rounded-full bg-card px-4 text-[15px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="truncate">{orchard.name}</span>
          <ChevronDown className="size-4 shrink-0" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-56">
          {orchards.map((o) => (
            <DropdownMenuItem key={o.id} className="min-h-11" asChild>
              <Link to={`/settings/${o.id}`} replace>
                <span className="truncate">{o.name}</span>
                {o.id === orchard.id && <Check className="ml-auto" />}
              </Link>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem className="min-h-11" onClick={() => setCreating(true)}>
            <Plus />
            <Trans>New orchard</Trans>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Sheet open={creating} onOpenChange={setCreating}>
        <SheetContent>
          <CreateOrchard onCreated={() => setCreating(false)} />
        </SheetContent>
      </Sheet>
    </>
  )
}

export default OrchardSwitcher
