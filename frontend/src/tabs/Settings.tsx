import { useEffect, type ReactNode } from "react"
import { useParams } from "react-router"
import { Plus } from "lucide-react"
import { Plural, Trans } from "@lingui/react/macro"
import AccountButton from "@/components/AccountButton"
import CreateStation from "@/components/CreateStation"
import InviteBanner from "@/components/InviteBanner"
import { LanguageSwitcher } from "@/components/LanguageSwitcher"
import { ModeToggle } from "@/components/ModeToggle"
import OrchardActions from "@/components/OrchardActions"
import OrchardAlerts from "@/components/OrchardAlerts"
import OrchardPeople from "@/components/OrchardPeople"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet"
import { useFarmContext } from "@/hooks/useFarm"
import OrchardSwitcher from "./OrchardSwitcher"
import { Page, Section } from "./Page"
import Row from "./Row"

/** Remembers the orchard Settings was last opened for. */
const STORAGE_KEY = "agrinode-orchard"

/** A line of a settings list: what it is on the left, its control on the right. */
function Control({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <li className="flex min-h-14 items-center justify-between gap-3 px-4 py-2">
      <span className="text-[15px] font-semibold">{label}</span>
      {children}
    </li>
  )
}

/**
 * Everything that is set up once: alerts, people, the orchard and its stations,
 * the app itself. The orchard is in the address, so other pages can link to its
 * settings; without one it is the orchard last opened here.
 */
function Settings() {
  const { orchardId } = useParams<{ orchardId: string }>()
  const orchards = useFarmContext().farm.map((state) => state.orchard)
  const wanted = orchardId ?? localStorage.getItem(STORAGE_KEY)
  const orchard = orchards.find((o) => o.id === wanted) ?? orchards[0]
  const stations = orchard.stations ?? []
  const stationCount = stations.length

  useEffect(() => {
    if (orchardId) localStorage.setItem(STORAGE_KEY, orchardId)
  }, [orchardId])

  return (
    <Page className="space-y-6">
      <InviteBanner />
      <header>
        <h1 className="font-display text-[26px]/[30px] font-semibold">
          <Trans>Settings</Trans>
        </h1>
        <OrchardSwitcher orchards={orchards} orchard={orchard} />
      </header>

      <OrchardAlerts orchardId={orchard.id} />

      {orchard.role === "owner" && <OrchardPeople orchardId={orchard.id} />}

      <Section title={<Plural value={stationCount} one="# station" other="# stations" />}>
        <ul className="divide-y rounded-2xl bg-card">
          {stations.map((station) => (
            <li key={station.id}>
              <Row
                to={`/station/${station.id}`}
                className="px-4"
                title={station.name}
                detail={!station.location && <Trans>No location set</Trans>}
              />
            </li>
          ))}
          {orchard.role !== "viewer" && (
            <li className="px-4 py-3">
              <Sheet>
                <SheetTrigger asChild>
                  <Button variant="outline" size="sm">
                    <Plus />
                    <Trans>Create Station</Trans>
                  </Button>
                </SheetTrigger>
                <SheetContent>
                  <CreateStation />
                </SheetContent>
              </Sheet>
            </li>
          )}
        </ul>
      </Section>

      <Section title={orchard.name}>
        <OrchardActions orchardId={orchard.id} orchardName={orchard.name} role={orchard.role} />
      </Section>

      <Section title={<Trans>App</Trans>}>
        <ul className="divide-y rounded-2xl bg-card">
          <Control label={<Trans>Language</Trans>}>
            <LanguageSwitcher />
          </Control>
          <Control label={<Trans>Appearance</Trans>}>
            <ModeToggle />
          </Control>
          <Control label={<Trans>Account</Trans>}>
            <AccountButton />
          </Control>
        </ul>
      </Section>
    </Page>
  )
}

export default Settings
