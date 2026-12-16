import { NavLink, useLocation } from "react-router"
import { CalendarDays, Droplet, SlidersHorizontal, Snowflake, Sun, type LucideIcon } from "lucide-react"
import { i18n, type MessageDescriptor } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { frostIsNear, waterIsSoon, type OrchardState } from "@/hooks/useFarm"
import { useMyInvites } from "@/hooks/usePeople"
import { cn } from "@/lib/utils"

type Tab = { to: string; label: MessageDescriptor; icon: LucideIcon }

// What needs a decision now, what is coming, then the two jobs in depth.
const TABS: Tab[] = [
  { to: "/", label: msg`Today`, icon: Sun },
  { to: "/outlook", label: msg`Outlook`, icon: CalendarDays },
  { to: "/water", label: msg`Water`, icon: Droplet },
  { to: "/frost", label: msg`Frost`, icon: Snowflake },
  { to: "/settings", label: msg`Settings`, icon: SlidersHorizontal },
]

/**
 * The app's navigation: a bar under the thumb on a phone, a rail on the left
 * from tablet width up. A dot marks a tab that has something to act on.
 */
function TabBar({ farm }: { farm: OrchardState[] }) {
  const { t } = useLingui()
  const { data: invites } = useMyInvites()
  const { pathname } = useLocation()
  // An orchard and its stations are reached from Today, and belong to it.
  const home = pathname === "/" || pathname.startsWith("/orchard/") || pathname.startsWith("/station/")

  const dots: Record<string, string | false> = {
    "/water": farm.some(waterIsSoon) && "bg-dry",
    "/frost": frostIsNear(farm) && "bg-wet",
    // Invitations to other orchards are answered in Settings.
    "/settings": !!invites?.length && "bg-primary",
  }

  return (
    <nav
      aria-label={t`Main`}
      className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-card px-1 pb-[env(safe-area-inset-bottom)] md:inset-y-0 md:right-auto md:w-20 md:grid-cols-1 md:content-start md:border-t-0 md:border-r md:px-2 md:pt-4"
    >
      {TABS.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === "/"}
          className={({ isActive }) =>
            cn(
              "relative flex h-14 min-w-0 flex-col items-center justify-center gap-0.5 text-[10px] font-semibold md:h-16",
              (to === "/" ? home : isActive) ? "text-primary" : "text-muted-foreground"
            )
          }
        >
          <Icon className="size-5" aria-hidden />
          {dots[to] && (
            <>
              <span className={cn("absolute top-2 left-1/2 ml-1.5 size-2.5 rounded-full border-2 border-card", dots[to])} />
              <span className="sr-only">
                <Trans>Needs attention:</Trans>
              </span>
            </>
          )}
          <span className="max-w-full truncate">{i18n._(label)}</span>
        </NavLink>
      ))}
    </nav>
  )
}

export default TabBar
