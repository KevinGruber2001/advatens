import type { ReactNode } from "react"
import { Link } from "react-router"
import { ChevronRight, type LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { DETAIL } from "./Page"

const TONES = { frost: "bg-wet/12 text-wet", warn: "bg-dry/15 text-dry", quiet: "bg-muted text-muted-foreground" }
export type Tone = keyof typeof TONES

/** The circle an icon sits in at the start of a row. */
export function RowIcon({ icon: Icon, tone }: { icon: LucideIcon; tone: Tone }) {
  return (
    <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-full", TONES[tone])}>
      <Icon className="size-[18px]" aria-hidden />
    </span>
  )
}

/** A line of a list that leads somewhere: what it is, one line of detail, and a value on the right. */
function Row({
  to,
  lead,
  title,
  detail,
  value,
  className,
}: {
  to: string
  lead?: ReactNode
  title: ReactNode
  detail?: ReactNode
  value?: ReactNode
  className?: string
}) {
  return (
    <Link to={to} className={cn("flex min-h-13 items-center gap-3 px-4 py-3", className)}>
      {lead}
      <span className="min-w-0 flex-1">
        <span className="block text-sm/5 font-semibold">{title}</span>
        {detail && <span className={cn("block", DETAIL)}>{detail}</span>}
      </span>
      {value}
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </Link>
  )
}

export default Row
