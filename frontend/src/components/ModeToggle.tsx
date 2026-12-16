import { Trans } from "@lingui/react/macro"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useTheme } from "@/components/ThemeProvider"

/** Chooses light, dark or the device's own setting; its trigger names the current choice. */
export function ModeToggle() {
  const { theme, setTheme } = useTheme()
  const light = <Trans>Light</Trans>
  const dark = <Trans>Dark</Trans>
  const system = <Trans>System</Trans>

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="-mr-3 font-normal">
          {theme === "light" ? light : theme === "dark" ? dark : system}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => setTheme("light")}>{light}</DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme("dark")}>{dark}</DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme("system")}>{system}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
