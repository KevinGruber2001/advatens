import { z } from "zod"
import { t } from "@lingui/core/macro"
import { says } from "./zod"

/** An orchard's name, with the limits the API sets in OrchardCreate and OrchardUpdate. */
export const orchardName = z
  .string(says(() => t`Use a name of 2 to 32 characters.`))
  .min(2)
  .max(32)
