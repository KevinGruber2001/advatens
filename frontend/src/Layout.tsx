import { Outlet } from "react-router"
import { Leaf, LoaderCircle } from "lucide-react"
import { Trans } from "@lingui/react/macro"
import AccountButton from "./components/AccountButton"
import CreateOrchard from "./components/CreateOrchard"
import InviteBanner from "./components/InviteBanner"
import { LanguageSwitcher } from "./components/LanguageSwitcher"
import { Button } from "./components/ui/button"
import { Sheet, SheetContent, SheetTrigger } from "./components/ui/sheet"
import { useFarm, type FarmContext } from "./hooks/useFarm"
import { cn } from "./lib/utils"
import { useOrchards } from "./hooks/useOrchards"
import { useReportLocale } from "./hooks/useReportLocale"
import TabBar from "./tabs/TabBar"

/** What someone without an orchard sees: nothing to show yet, so the one thing to do. */
function Welcome() {
  return (
    <div className="flex flex-1 flex-col px-5 pt-5 pb-6">
      <div className="mb-4 flex items-center justify-end gap-2">
        <LanguageSwitcher />
        <AccountButton />
      </div>
      {/* Someone new may have been invited to an orchard rather than own one. */}
      <InviteBanner />
      <div className="m-auto flex max-w-sm flex-col items-center text-center">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
          <Leaf className="size-7" />
        </span>
        <h1 className="mt-5 font-display text-[26px]/[30px] font-semibold">
          <Trans>Welcome to AgriNode</Trans>
        </h1>
        <p className="mt-2 text-sm/5 text-muted-foreground">
          <Trans>Create your first orchard to see it from above and to add its stations.</Trans>
        </p>
        <Sheet>
          <SheetTrigger asChild>
            <Button size="lg" className="mt-6 h-12 rounded-full px-8">
              <Trans>Create Orchard</Trans>
            </Button>
          </SheetTrigger>
          <SheetContent>
            <CreateOrchard />
          </SheetContent>
        </Sheet>
      </div>
    </div>
  )
}

// Everything a signed-in user sees: the current tab, and the tab bar under it.
function Layout() {
  useReportLocale()
  const { data: orchards, isPending, isError } = useOrchards()
  // The state of the whole farm, read here once for the tab bar and every tab.
  const context = useFarm(orchards ?? [])
  const hasOrchard = !!orchards?.length

  return (
    // The padding keeps content clear of the notch, and of the tab bar: below it on a phone, beside it on wider screens.
    <div
      className={cn(
        "flex min-h-svh flex-col pt-[env(safe-area-inset-top)]",
        hasOrchard && "pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0 md:pl-20"
      )}
    >
      {isPending ? (
        <LoaderCircle className="m-auto size-6 animate-spin text-muted-foreground" />
      ) : isError ? (
        <p className="m-auto px-5 text-center text-sm text-destructive">
          <Trans>Failed to load</Trans>
        </p>
      ) : !hasOrchard ? (
        <Welcome />
      ) : (
        <>
          <Outlet context={context satisfies FarmContext} />
          <TabBar farm={context.farm} />
        </>
      )}
    </div>
  )
}

export default Layout
