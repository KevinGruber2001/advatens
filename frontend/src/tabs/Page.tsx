import type { ReactNode } from "react"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

// What every tab is laid out with, so they stay the same size and rhythm.

export function Page({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("mx-auto w-full max-w-2xl px-5 pt-5 pb-6", className)}>{children}</div>
}

/** The small line over a headline: the date, or what the page is based on. */
export function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="text-[13px] text-muted-foreground">{children}</p>
}

/** The one thing a page has to say. */
export function Headline({ children }: { children: ReactNode }) {
  return <h1 className="mt-2 font-display text-[26px]/[30px] font-semibold text-balance">{children}</h1>
}

/** Stands in for a headline and its cards while the readings load. */
export function Loading() {
  return (
    <div className="mt-3 space-y-2.5">
      <Skeleton className="h-8 w-4/5" />
      <Skeleton className="h-36 w-full rounded-2xl" />
      <Skeleton className="h-36 w-full rounded-2xl" />
    </div>
  )
}

/** A titled part of a page; `card` puts its content on one surface. */
export function Section({ title, card, children }: { title: ReactNode; card?: boolean; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 text-[13px] font-semibold text-muted-foreground">{title}</h2>
      {card ? <div className="overflow-hidden rounded-2xl bg-card pt-3">{children}</div> : children}
    </section>
  )
}

const PILLS = {
  frost: "bg-wet/15 text-wet",
  warn: "bg-dry/15 text-dry",
  good: "bg-good/15 text-good",
  quiet: "bg-muted text-muted-foreground",
  // On a filled card.
  solid: "bg-background text-foreground",
}

/** A state in a word, in the corner of a card. */
export function Pill({ tone, children }: { tone: keyof typeof PILLS; children: ReactNode }) {
  return (
    <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-xs/[18px] font-semibold", PILLS[tone])}>{children}</span>
  )
}
