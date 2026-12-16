// Mock data fixtures for decoupled frontend development
import { mockPlots } from "./plots"

const STATION_IDS = {
  alpine1: "a1b2c3d4-1111-4000-a000-000000000001",
  alpine2: "a1b2c3d4-1111-4000-a000-000000000002",
  alpine3: "a1b2c3d4-1111-4000-a000-000000000003",
  valley1: "a1b2c3d4-2222-4000-a000-000000000001",
  valley2: "a1b2c3d4-2222-4000-a000-000000000002",
}

const ORCHARD_IDS = {
  alpine: "f47ac10b-58cc-4372-a567-0e02b2c3d479",
  valley: "6ba7b810-9dad-11d1-80b4-00c04fd430c8",
}

export type MockStation = {
  id: string
  orchard_id: string
  name: string
  device_id: string
  location?: { latitude: number; longitude: number; accuracy_m?: number }
}

// Locations fall inside each orchard's mock plot (see ./plots). Alpine has
// every station placed; Valley keeps one unplaced and one hand-placed (no
// accuracy) so both states are exercised.
export const mockStations: Record<"alpine" | "valley", MockStation[]> = {
  alpine: [
    {
      id: STATION_IDS.alpine1, orchard_id: ORCHARD_IDS.alpine, name: "North Slope Sensor", device_id: "dev-001-north",
      location: { latitude: 46.52848, longitude: 11.23878, accuracy_m: 4.2 },
    },
    {
      id: STATION_IDS.alpine2, orchard_id: ORCHARD_IDS.alpine, name: "South Ridge Sensor", device_id: "dev-002-south",
      location: { latitude: 46.52715, longitude: 11.23733, accuracy_m: 6.8 },
    },
    {
      id: STATION_IDS.alpine3, orchard_id: ORCHARD_IDS.alpine, name: "Creek Bed Sensor", device_id: "dev-003-creek",
      location: { latitude: 46.5281, longitude: 11.23788, accuracy_m: 3.5 },
    },
  ],
  valley: [
    {
      id: STATION_IDS.valley1, orchard_id: ORCHARD_IDS.valley, name: "Main Field Sensor", device_id: "dev-004-main",
      location: { latitude: 46.52501, longitude: 11.23676 },
    },
    { id: STATION_IDS.valley2, orchard_id: ORCHARD_IDS.valley, name: "Greenhouse Sensor", device_id: "dev-005-green" },
  ],
}

type MockOrchard = {
  id: string
  role: "viewer" | "manager" | "owner"
  name: string
  stations: MockStation[]
  parcel?: { municipality: number; number: string }
  plot?: { outline: number[][]; area: number }
}

export const mockOrchards: MockOrchard[] = [
  {
    id: ORCHARD_IDS.alpine,
    role: "owner" as const,
    name: "Alpine Orchard",
    stations: mockStations.alpine,
    parcel: { municipality: 812, number: "464/2" }, // Terlan
    plot: mockPlots["812:464/2"],
  },
  {
    id: ORCHARD_IDS.valley,
    role: "owner" as const,
    name: "Valley Orchard",
    stations: mockStations.valley,
    parcel: { municipality: 606, number: "1453" }, // Andrian
    plot: mockPlots["606:1453"],
  },
]

export const allStations = [...mockStations.alpine, ...mockStations.valley]

// What each station reads right now, and how it got there. Shaped so every
// state of the Water and Frost tabs shows up: soil that dries at its own pace
// after a watering some days ago, and a clear night that is close to its
// coldest hour. Stations without an entry (ones created in the session) have no readings.
type Profile = {
  moisture: number
  dryingPerDay: number
  /** How long ago the soil was last wetted, if within the week. */
  wateredDaysAgo?: number
  temperature: number
  /** How far the afternoon is above the coldest hour of the night. */
  dayNightSwing: number
}

const PROFILES: Record<string, Profile> = {
  [STATION_IDS.alpine1]: { moisture: 31, dryingPerDay: 3, wateredDaysAgo: 3, temperature: 1.4, dayNightSwing: 12 },
  [STATION_IDS.alpine2]: { moisture: 46, dryingPerDay: 2.5, wateredDaysAgo: 3, temperature: 2.6, dayNightSwing: 11 },
  [STATION_IDS.alpine3]: { moisture: 58, dryingPerDay: 2, wateredDaysAgo: 5, temperature: 1.9, dayNightSwing: 10 },
  [STATION_IDS.valley1]: { moisture: 44, dryingPerDay: 1.5, temperature: -0.4, dayNightSwing: 13 },
  [STATION_IDS.valley2]: { moisture: 62, dryingPerDay: 0, temperature: 3.2, dayNightSwing: 8 },
}

const noise = (size: number) => (Math.random() - 0.5) * 2 * size

function soilMoisture(profile: Profile, hoursAgo: number) {
  const wateredHoursAgo = (profile.wateredDaysAgo ?? Infinity) * 24
  // Before the watering the soil had dried down to a little under where it stands now.
  const dried =
    hoursAgo < wateredHoursAgo
      ? profile.moisture + (profile.dryingPerDay * hoursAgo) / 24
      : profile.moisture - 4 + (profile.dryingPerDay * (hoursAgo - wateredHoursAgo)) / 24
  return dried + noise(0.3)
}

function temperature(profile: Profile, hoursAgo: number) {
  // A daily wave whose coldest point is two hours from now, so it is still falling.
  const sinceColdest = ((hoursAgo + 2) / 24) * 2 * Math.PI
  const aboveNow = (1 - Math.cos((2 / 24) * 2 * Math.PI)) / 2
  return profile.temperature + profile.dayNightSwing * ((1 - Math.cos(sinceColdest)) / 2 - aboveNow) + noise(0.1)
}

// A week of hourly readings, the newest one from this hour.
function generateMetrics(stationId: string, metricType: string, count: number = 168) {
  const now = Date.now()
  const hourMs = 60 * 60 * 1000
  const profile = PROFILES[stationId]

  return Array.from({ length: count }, (_, i) => {
    const hoursAgo = count - 1 - i
    const value =
      metricType === "temperature"
        ? temperature(profile, hoursAgo)
        : metricType === "soil_moisture"
          ? soilMoisture(profile, hoursAgo)
          : 3.9 + noise(0.2) // battery, in volts as real device payloads have it
    return {
      station_id: stationId,
      metric_type: metricType,
      timestamp: new Date(now - hoursAgo * hourMs).toISOString(),
      value: Math.round(value * 100) / 100,
    }
  })
}

// Pre-generate metrics for every station + metric type combination
const metricTypes = ["temperature", "soil_moisture", "battery_level"] as const

export const mockMetrics: Record<string, ReturnType<typeof generateMetrics>> = {}

for (const station of allStations) {
  for (const type of metricTypes) {
    mockMetrics[`${station.id}:${type}`] = generateMetrics(station.id, type)
  }
}

// --- Alerting ---------------------------------------------------------------

type MockAlertRule = {
  id: string
  orchard_id: string
  name: string
  kind: "threshold" | "offline"
  metric_type?: string
  comparison?: "below" | "above"
  threshold?: number
  offline_minutes?: number
  channels: string[]
  enabled: boolean
}

// The alerts every new orchard starts with; mirrors the CreateOrchard query
// on the server (server/internal/db/queries/orchard.sql).
const DEFAULT_ALERT_RULES: Omit<MockAlertRule, "id" | "orchard_id">[] = [
  { name: "Low temperature", kind: "threshold", metric_type: "temperature", comparison: "below", threshold: 3, channels: ["email"], enabled: true },
  { name: "Frost", kind: "threshold", metric_type: "temperature", comparison: "below", threshold: 0, channels: ["email"], enabled: true },
  { name: "Soil too dry", kind: "threshold", metric_type: "soil_moisture", comparison: "below", threshold: 25, channels: ["email"], enabled: true },
  { name: "Battery low", kind: "threshold", metric_type: "battery_level", comparison: "below", threshold: 3.7, channels: ["email"], enabled: true },
  { name: "Station offline", kind: "offline", offline_minutes: 60, channels: ["email"], enabled: true },
]

export function defaultAlertRules(orchardId: string): MockAlertRule[] {
  return DEFAULT_ALERT_RULES.map((rule) => ({ ...rule, id: crypto.randomUUID(), orchard_id: orchardId }))
}

// The mock user's own rules.
export const mockAlertRules: MockAlertRule[] = mockOrchards.flatMap((o) => defaultAlertRules(o.id))

const alpineRule = (name: string) =>
  mockAlertRules.find((r) => r.orchard_id === ORCHARD_IDS.alpine && r.name === name)!

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 60 * 60 * 1000).toISOString()

type MockAlertEvent = {
  id: string
  rule_id: string
  rule_name: string
  station_id: string
  station_name: string
  kind: "threshold" | "offline"
  metric_type?: string
  comparison?: "below" | "above"
  threshold?: number
  trigger_value?: number
  fired_at: string
  resolved_at?: string
}

// One alert that is firing right now and one that has resolved, so both
// states are visible in mock mode.
export const mockAlertEvents: MockAlertEvent[] = [
  {
    id: crypto.randomUUID(),
    rule_id: alpineRule("Low temperature").id,
    rule_name: "Low temperature",
    station_id: STATION_IDS.alpine1,
    station_name: "North Slope Sensor",
    kind: "threshold",
    metric_type: "temperature",
    comparison: "below",
    threshold: 3,
    trigger_value: 2.4,
    fired_at: hoursAgo(1.5),
  },
  {
    id: crypto.randomUUID(),
    rule_id: alpineRule("Station offline").id,
    rule_name: "Station offline",
    station_id: STATION_IDS.alpine3,
    station_name: "Creek Bed Sensor",
    kind: "offline",
    fired_at: hoursAgo(30),
    resolved_at: hoursAgo(27),
  },
]

// --- People: who has access, and invitations ---

type MockMember = { user_id: string; name?: string; email?: string; role: "viewer" | "manager" | "owner" }
type MockOrchardInvite = { id: string; email: string; role: "viewer" | "manager"; created_at: string }
type MockMyInvite = { orchard_id: string; orchard_name: string; role: "viewer" | "manager"; invited_by?: string }

// The signed-in mock user, who owns the orchards above.
export const mockMe: MockMember = { user_id: "user_mock", name: "Mock User", email: "you@example.com", role: "owner" }

export const mockMembers: Record<string, MockMember[]> = {
  [ORCHARD_IDS.alpine]: [
    mockMe,
    { user_id: "user_anna", name: "Anna Pichler", email: "anna@example.com", role: "manager" },
  ],
  [ORCHARD_IDS.valley]: [mockMe],
}

export const mockOrchardInvites: Record<string, MockOrchardInvite[]> = {
  [ORCHARD_IDS.alpine]: [
    {
      id: "c0ffee00-0000-4000-a000-000000000001",
      email: "ben@example.com",
      role: "viewer",
      created_at: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    },
  ],
}

// An invite waiting for the mock user, from someone else's orchard.
export const mockMyInvites: MockMyInvite[] = [
  {
    orchard_id: "0b5e55ed-0000-4000-a000-000000000001",
    orchard_name: "Hillside Orchard",
    role: "viewer",
    invited_by: "maria@example.com",
  },
]
