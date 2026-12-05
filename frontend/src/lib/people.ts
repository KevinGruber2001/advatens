import type z from "zod"
import type { schemas } from "generated.api"

export type OrchardMember = z.infer<typeof schemas.OrchardMember>
export type OrchardInvite = z.infer<typeof schemas.OrchardInvite>
export type InviteResult = z.infer<typeof schemas.InviteResult>
export type MyInvite = z.infer<typeof schemas.MyInvite>
export type InvitableRole = z.infer<typeof schemas.InvitableRole>

export const ROLE_LABELS: Record<OrchardMember["role"], string> = {
  viewer: "Viewer",
  manager: "Manager",
  owner: "Owner",
}

// What a role lets someone do, phrased to follow "can ...".
export const ROLE_CAN: Record<InvitableRole, string> = {
  viewer: "see the stations and their readings",
  manager: "see the stations and their readings, and change the orchard and its stations",
}

/** "Alpine Orchard", "Alpine Orchard and Valley Orchard", "Alpine Orchard and 2 more". */
export function listNames(names: string[]): string {
  if (names.length <= 2) return names.join(" and ")
  return `${names[0]} and ${names.length - 1} more`
}
