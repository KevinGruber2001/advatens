import { isAxiosError } from "axios"
import { i18n, type MessageDescriptor } from "@lingui/core"
import { msg, t } from "@lingui/core/macro"
import type z from "zod"
import type { schemas } from "generated.api"

type ErrorKey = z.infer<typeof schemas.ErrorKey>

// The text for each key the API answers a failed request with (ErrorKey in
// openapi.yml). A key added there does not compile here until it has one.
const ERROR_MESSAGES: Record<ErrorKey, MessageDescriptor> = {
  unauthorized: msg`You are signed out. Sign in again.`,
  forbidden: msg`Your role on this orchard does not allow this.`,
  not_found: msg`This no longer exists, or you no longer have access to it.`,
  invalid_request: msg`The server did not accept this input. Check it and try again.`,
  invalid_email: msg`Enter a valid email address.`,
  alert_kind_immutable: msg`What an alert watches cannot be changed. Delete it and add a new one.`,
  channel_unavailable: msg`This channel is not set up on the server yet.`,
  test_notification_failed: msg`The test notification could not be delivered.`,
  user_lookup_failed: msg`The accounts could not be looked up. Please try again.`,
  owner_role_fixed: msg`The owner's role cannot be changed.`,
  owner_cannot_be_removed: msg`The owner cannot be removed. Delete the orchard instead.`,
  owner_cannot_leave: msg`The owner cannot leave. Delete the orchard instead.`,
  parcel_number_invalid: msg`Parcel numbers look like 464 or 464/2.`,
  parcel_not_found: msg`There is no parcel with that number in that municipality.`,
  parcel_without_plot: msg`That parcel has no cultivated plot in the farm register.`,
  geodata_unavailable: msg`The provincial geodata service did not answer. Please try again.`,
}

/** What went wrong with a request, in the app's language. */
export function apiErrorMessage(error: unknown): string {
  if (isAxiosError(error)) {
    const key = (error.response?.data as { key?: unknown } | undefined)?.key
    if (typeof key === "string" && key in ERROR_MESSAGES) return i18n._(ERROR_MESSAGES[key as ErrorKey])
    if (!error.response) return t`The server could not be reached. Check your connection and try again.`
  }
  return t`Something went wrong. Please try again.`
}
