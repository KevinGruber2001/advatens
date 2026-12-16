import { useState, type ReactNode } from "react"
import { Trans } from "@lingui/react/macro"
import type { Orchard } from "@/hooks/useFarm"
import { cn } from "@/lib/utils"
import Row from "./Row"

export const CARD = "flex w-full flex-col rounded-2xl bg-card px-4 py-3.5 text-left"

/**
 * An orchard's card on a farm-wide tab. A tap opens what is behind its summary;
 * the last thing in there is always the way to the orchard itself.
 */
function ExpandableCard({
  orchard,
  summary,
  className,
  children,
}: {
  orchard: Orchard
  summary: ReactNode
  className?: string
  children?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const name = orchard.name

  return (
    <>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={cn(CARD, className)}>
        {summary}
      </button>
      {open && (
        <div className="mt-2.5 space-y-2.5">
          {children}
          <Row to={`/orchard/${orchard.id}`} title={<Trans>Open {name}</Trans>} className="rounded-2xl bg-card px-4" />
        </div>
      )}
    </>
  )
}

export default ExpandableCard
