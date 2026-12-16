import type { ReactNode } from "react"
import { Link } from "react-router"
import { ChevronRight, type LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"

const TONES = { frost: "bg-wet/15 text-wet", warn: "bg-dry/15 text-dry", quiet: "bg-muted text-foreground" }
export type Tone = keyof typeof TONES

/** The square an icon sits in at the start of a row. */
export function RowIcon({ icon: Icon, tone }: { icon: LucideIcon; tone: Tone }) {
  return (
    <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl", TONES[tone])}>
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
  /** What stands before the text: an icon, or a chart's colour. */
  lead?: ReactNode
  title: ReactNode
  detail?: ReactNode
  value?: ReactNode
  className?: string
}) {
  return (
    <Link to={to} className={cn("flex min-h-13 items-center gap-3 py-2", className)}>
      {lead}
      <span className="min-w-0 flex-1">
        <span className="block text-[15px]/5 font-semibold">{title}</span>
        {detail && <span className="block text-[13px]/[18px] text-muted-foreground">{detail}</span>}
      </span>
      {value}
      <ChevronRight className="size-[18px] shrink-0 text-muted-foreground" aria-hidden />
    </Link>
  )
}

export default Row
