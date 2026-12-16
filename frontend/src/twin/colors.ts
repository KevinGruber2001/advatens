import { moistureLevel, type MoistureLevel } from "@/lib/insights"

// The twin's colours. Fixed rather than themed: they are drawn on an aerial
// photo, which is dark whatever theme the app is in.
export const ACCENT = "#7cf5b5"
const LEVEL_COLORS: Record<MoistureLevel, string> = { dry: "#ffb54a", good: ACCENT, wet: "#5ac8ff" }
const NO_READING = "#9aa4b2"

/** The colour of a station's pin: its soil moisture, or grey when it has not reported. */
export function moistureColor(value: number | undefined): string {
  return value === undefined ? NO_READING : LEVEL_COLORS[moistureLevel(value)]
}
