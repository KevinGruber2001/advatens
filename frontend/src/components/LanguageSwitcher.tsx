import { Check, Languages } from "lucide-react"
import { Trans, useLingui } from "@lingui/react/macro"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { LOCALES, chooseLocale, type Locale } from "@/lib/i18n"

/** `showValue` makes the trigger the current language's name, for a settings row, instead of an icon. */
export function LanguageSwitcher({ showValue = false }: { showValue?: boolean }) {
  const { i18n } = useLingui()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {showValue ? (
          <Button variant="ghost" size="sm" className="-mr-3 font-normal">
            {LOCALES[i18n.locale as Locale]}
          </Button>
        ) : (
          <Button variant="outline" size="icon">
            <Languages className="h-[1.2rem] w-[1.2rem]" />
            <span className="sr-only">
              <Trans>Change language</Trans>
            </span>
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {(Object.keys(LOCALES) as Locale[]).map((locale) => (
          <DropdownMenuItem key={locale} lang={locale} onClick={() => chooseLocale(locale)}>
            {LOCALES[locale]}
            {locale === i18n.locale && <Check className="ml-auto" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
