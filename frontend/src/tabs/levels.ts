import { moistureLevel, type MoistureLevel } from "@/lib/insights"

// The colour of a soil moisture reading, as text and as a fill.
const LEVEL_TEXT: Record<MoistureLevel, string> = { dry: "text-dry", good: "text-good", wet: "text-wet" }
export const LEVEL_FILL: Record<MoistureLevel, string> = { dry: "bg-dry", good: "bg-good", wet: "bg-wet" }

export function levelText(moisture: number | undefined): string {
  return moisture === undefined ? "text-muted-foreground" : LEVEL_TEXT[moistureLevel(moisture)]
}
