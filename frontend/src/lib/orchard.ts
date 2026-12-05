import { z } from "zod"

/** An orchard's name, with the limits the API sets in OrchardCreate and OrchardUpdate. */
export const orchardName = z.string().min(2).max(32)
