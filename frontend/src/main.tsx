import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "@fontsource-variable/inter"
import "@fontsource-variable/space-grotesk"
import "./index.css"
import App from "./App.tsx"
import { BrowserRouter, Route, Routes } from "react-router"
import { ThemeProvider } from "./components/ThemeProvider.tsx"

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { i18n } from "@lingui/core"
import { I18nProvider } from "@lingui/react"
import { deDE, itIT } from "@clerk/localizations"
import { activateLocale, detectLocale, useLocale, type Locale } from "./lib/i18n.ts"
import StationOverview from "./components/StationOverview.tsx"
import Today from "./tabs/Today.tsx"
import Outlook from "./tabs/Outlook.tsx"
import Orchard from "./tabs/Orchard.tsx"
import Water from "./tabs/Water.tsx"
import Frost from "./tabs/Frost.tsx"
import Settings from "./tabs/Settings.tsx"

const IS_MOCK = import.meta.env.VITE_MOCK === "true"

// Clerk's own screens (sign-in, account menu). English is its default.
const CLERK_LOCALIZATIONS: Partial<Record<Locale, typeof deDE>> = { de: deDE, it: itIT }

async function getClerkProvider() {
  if (IS_MOCK) {
    const { MockClerkProvider } = await import("./mocks/MockClerkProvider.tsx")
    return { Provider: MockClerkProvider, publishableKey: undefined }
  }
  const { ClerkProvider } = await import("@clerk/react-router")
  const key = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY
  if (!key) throw new Error("Add your CLERK publish key")
  return { Provider: ClerkProvider, publishableKey: key }
}

async function boot() {
  if (IS_MOCK) {
    const { worker } = await import("./mocks/browser.ts")
    await worker.start({ onUnhandledRequest: "bypass" })
  }

  const [{ Provider: AuthProvider, publishableKey }] = await Promise.all([
    getClerkProvider(),
    activateLocale(detectLocale()),
  ])

  const queryClient = new QueryClient()

  function Root() {
    const locale = useLocale()
    const authProps = publishableKey ? { publishableKey, localization: CLERK_LOCALIZATIONS[locale] } : {}

    return (
      <QueryClientProvider client={queryClient}>
        <ThemeProvider defaultTheme="dark" storageKey="vite-ui-theme">
          <BrowserRouter>
            <AuthProvider {...authProps}>
              <Routes>
                <Route path="/" element={<App />}>
                  <Route index element={<Today />} />
                  <Route path="outlook" element={<Outlook />} />
                  <Route path="water" element={<Water />} />
                  <Route path="frost" element={<Frost />} />
                  <Route path="settings/:orchardId?" element={<Settings />} />
                  <Route path="orchard/:orchardId" element={<Orchard />} />
                  <Route path="station/:stationId" element={<StationOverview />} />
                </Route>
              </Routes>
            </AuthProvider>
          </BrowserRouter>
        </ThemeProvider>
      </QueryClientProvider>
    )
  }

  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <I18nProvider i18n={i18n}>
        <Root />
      </I18nProvider>
    </StrictMode>
  )
}

boot()
