import { useState, type ReactNode } from "react"
import { i18n } from "@lingui/core"
import { plural } from "@lingui/core/macro"
import { Plus } from "lucide-react"
import { Trans } from "@lingui/react/macro"
import AccountButton from "@/components/AccountButton"
import CreateOrchard from "@/components/CreateOrchard"
import InviteBanner from "@/components/InviteBanner"
import { LanguageSwitcher } from "@/components/LanguageSwitcher"
import { ModeToggle } from "@/components/ModeToggle"
import { Sheet, SheetContent } from "@/components/ui/sheet"
import { useFarmContext } from "@/hooks/useFarm"
import { useLocale } from "@/lib/i18n"
import { ROLE_LABELS } from "@/lib/people"
import { cn } from "@/lib/utils"
import { ACTION, PANEL, Page, Section } from "./Page"
import Row from "./Row"

/** A line of a settings list: what it is on the left, its control on the right. */
function Control({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <li className="flex min-h-13 items-center justify-between gap-3 px-4 py-2">
      <span className="text-sm/5 font-semibold">{label}</span>
      {children}
    </li>
  )
}

/**
 * The app and the account: invitations, the orchards and the way to add one,
 * language, appearance. What is set up for one orchard is on that orchard's page.
 */
function Settings() {
  const { farm } = useFarmContext()
  const [creating, setCreating] = useState(false)
  useLocale()

  return (
    <Page eyebrow={<Trans>App & account</Trans>} title={<Trans>Settings</Trans>}>
      <InviteBanner />

      <Section
        title={<Trans>Your orchards</Trans>}
        action={
          <button type="button" className={ACTION} onClick={() => setCreating(true)}>
            <Plus className="size-3.5" aria-hidden />
            <Trans>Add orchard</Trans>
          </button>
        }
      >
        <ul className={cn(PANEL, "divide-y")}>
          {farm.map(({ orchard }) => {
            const role = i18n._(ROLE_LABELS[orchard.role])
            return (
              <li key={orchard.id}>
                <Row
                  to={`/orchard/${orchard.id}`}
                  title={orchard.name}
                  detail={plural(orchard.stations?.length ?? 0, { one: `# station · ${role}`, other: `# stations · ${role}` })}
                />
              </li>
            )
          })}
        </ul>
      </Section>

      <Section title={<Trans>App</Trans>}>
        <ul className={cn(PANEL, "divide-y")}>
          <Control label={<Trans>Language</Trans>}>
            <LanguageSwitcher showValue />
          </Control>
          <Control label={<Trans>Appearance</Trans>}>
            <ModeToggle />
          </Control>
          <Control label={<Trans>Account</Trans>}>
            <AccountButton />
          </Control>
        </ul>
      </Section>

      <Sheet open={creating} onOpenChange={setCreating}>
        <SheetContent>
          <CreateOrchard onCreated={() => setCreating(false)} />
        </SheetContent>
      </Sheet>
    </Page>
  )
}

export default Settings
