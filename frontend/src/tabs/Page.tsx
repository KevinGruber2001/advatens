import type { ReactNode } from "react"
import { useNavigate } from "react-router"
import { ArrowLeft } from "lucide-react"
import { useLingui } from "@lingui/react/macro"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

// What every page is built from, so they keep the same look and rhythm.

/** The surface every card, list and chart sits on. */
export const PANEL = "rounded-xl border bg-card shadow-[0_1px_2px_rgb(0_0_0/0.04)]"
/** Readings, times and other detail lines. */
export const DETAIL = "font-mono text-xs/[18px] tracking-tight text-muted-foreground"
/** A text link at the end of a section's label, such as "+ Add alert". */
export const ACTION = "flex items-center gap-0.5 text-xs font-semibold text-primary"
/** A card's own title. */
export const TITLE = "text-[15px]/5 font-semibold"

/**
 * A page: its header, then its content. `back` adds the way back, to where
 * the user came from, or to that path when the page was opened directly.
 */
export function Page({
  eyebrow,
  title,
  back,
  children,
}: {
  eyebrow: ReactNode
  title: ReactNode
  back?: string
  children: ReactNode
}) {
  const navigate = useNavigate()
  const { t } = useLingui()

  return (
    <div className="mx-auto w-full max-w-2xl">
      <header className="flex items-center gap-3 border-b px-4 pt-4 pb-3">
        {back !== undefined && (
          <button
            type="button"
            aria-label={t`Back`}
            onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate(back))}
            className={cn(PANEL, "flex size-10 shrink-0 items-center justify-center rounded-lg")}
          >
            <ArrowLeft className="size-[18px]" aria-hidden />
          </button>
        )}
        <div className="min-w-0">
          <p className={cn("truncate text-[11px]/4", back === undefined ? "font-semibold" : "font-mono text-muted-foreground")}>
            {eyebrow}
          </p>
          <h1 className="truncate text-[26px]/8 font-bold tracking-tight">{title}</h1>
        </div>
      </header>
      <div className="space-y-3 px-4 pt-4 pb-6">{children}</div>
    </div>
  )
}

/** A labelled part of a page; `action` sits at the end of the label. */
export function Section({ title, action, children }: { title: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-2 pt-2">
      <div className="flex items-baseline justify-between gap-3 px-0.5">
        <h2 className="text-[11px]/4 font-bold tracking-[0.08em] text-muted-foreground uppercase">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

/** Stands in for a page's cards while the readings load. */
export function Loading() {
  return (
    <>
      <Skeleton className="h-36 w-full rounded-xl" />
      <Skeleton className="h-36 w-full rounded-xl" />
    </>
  )
}

const PILLS = {
  frost: "bg-wet/12 text-wet",
  warn: "bg-dry/12 text-dry",
  good: "bg-good/12 text-good",
  alarm: "bg-destructive/12 text-destructive",
  quiet: "bg-muted text-muted-foreground",
}

/** A state in a word. */
export function Pill({ tone, children }: { tone: keyof typeof PILLS; children: ReactNode }) {
  return (
    <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px]/4 font-semibold whitespace-nowrap", PILLS[tone])}>
      {children}
    </span>
  )
}

/** Names the lines of the chart under it. */
export function Legend({ items }: { items: { name: string; color: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-medium">
      {items.map(({ name, color }) => (
        <li key={name} className="flex items-center gap-1.5">
          <span className="size-2 rounded-full" style={{ backgroundColor: color }} aria-hidden />
          {name}
        </li>
      ))}
    </ul>
  )
}
