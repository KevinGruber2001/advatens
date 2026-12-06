import { useEffect, useRef } from "react"

import { useLocale, type Locale } from "@/lib/i18n"
import { useApiClient } from "./useApiClient"

/**
 * Tells the server which language the app is shown in, once signed in and
 * again whenever it is changed, so that its emails (alerts, invitations) are
 * written in the same one.
 */
export function useReportLocale() {
  const locale = useLocale()
  const apiClient = useApiClient()
  const reported = useRef<Locale | null>(null)

  useEffect(() => {
    if (reported.current === locale) return
    reported.current = locale
    // A failure needs no message: the emails stay in the language reported
    // before, and the next visit reports again.
    apiClient.setMyLocale({ locale }).catch(() => {})
  }, [apiClient, locale])
}
