import type z from "zod"
import type { schemas } from "generated.api"
import { i18n, type MessageDescriptor } from "@lingui/core"
import { msg, t } from "@lingui/core/macro"

export type OrchardMember = z.infer<typeof schemas.OrchardMember>
export type OrchardInvite = z.infer<typeof schemas.OrchardInvite>
export type InviteResult = z.infer<typeof schemas.InviteResult>
export type MyInvite = z.infer<typeof schemas.MyInvite>
export type InvitableRole = z.infer<typeof schemas.InvitableRole>

// Translated where it is shown: i18n._(ROLE_LABELS[role]).
export const ROLE_LABELS: Record<OrchardMember["role"], MessageDescriptor> = {
  viewer: msg`Viewer`,
  manager: msg`Manager`,
  owner: msg`Owner`,
}

// What a role lets someone do.
export const ROLE_CAN: Record<InvitableRole, MessageDescriptor> = {
  viewer: msg`Can see the stations and their readings.`,
  manager: msg`Can see the stations and their readings, and change the orchard and its stations.`,
}

/** "Alpine Orchard", "Alpine Orchard and Valley Orchard", "Alpine Orchard and 2 more". */
export function listNames(names: string[]): string {
  if (names.length <= 2) return new Intl.ListFormat(i18n.locale, { type: "conjunction" }).format(names)
  const first = names[0]
  const more = names.length - 1
  return t`${first} and ${more} more`
}
