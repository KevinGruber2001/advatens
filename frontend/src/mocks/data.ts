// Mock data fixtures for decoupled frontend development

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

type MockOrchard = { id: string; owner_id: string; name: string; stations: MockStation[] }

// Alpine has every station placed; Valley keeps one unplaced and one
// hand-placed (no accuracy) so both states are exercised.
export const mockStations: Record<"alpine" | "valley", MockStation[]> = {
  alpine: [
    {
      id: STATION_IDS.alpine1, orchard_id: ORCHARD_IDS.alpine, name: "North Slope Sensor", device_id: "dev-001-north",
      location: { latitude: 46.60942, longitude: 11.15269, accuracy_m: 4.2 },
    },
    {
      id: STATION_IDS.alpine2, orchard_id: ORCHARD_IDS.alpine, name: "South Ridge Sensor", device_id: "dev-002-south",
      location: { latitude: 46.61015, longitude: 11.15436, accuracy_m: 6.8 },
    },
    {
      id: STATION_IDS.alpine3, orchard_id: ORCHARD_IDS.alpine, name: "Creek Bed Sensor", device_id: "dev-003-creek",
      location: { latitude: 46.60786, longitude: 11.15481, accuracy_m: 3.5 },
    },
  ],
  valley: [
    {
      id: STATION_IDS.valley1, orchard_id: ORCHARD_IDS.valley, name: "Main Field Sensor", device_id: "dev-004-main",
      location: { latitude: 46.6113, longitude: 11.15694 },
    },
    { id: STATION_IDS.valley2, orchard_id: ORCHARD_IDS.valley, name: "Greenhouse Sensor", device_id: "dev-005-green" },
  ],
}

export const mockOrchards: MockOrchard[] = [
  {
    id: ORCHARD_IDS.alpine,
    owner_id: "mock-user-001",
    name: "Alpine Orchard",
    stations: mockStations.alpine,
  },
  {
    id: ORCHARD_IDS.valley,
    owner_id: "mock-user-001",
    name: "Valley Orchard",
    stations: mockStations.valley,
  },
]

export const allStations = [...mockStations.alpine, ...mockStations.valley]

// Generate realistic time-series metric data (7 days of hourly data)
function generateMetrics(
  stationId: string,
  metricType: string,
  count: number = 168 // 7 days * 24 hours
) {
  const now = Date.now()
  const hourMs = 60 * 60 * 1000

  const ranges: Record<string, { base: number; variance: number }> = {
    temperature: { base: 18, variance: 8 },
    soil_moisture: { base: 45, variance: 15 },
    battery_level: { base: 3.9, variance: 0.2 }, // volts, matches real device payloads
  }

  const { base, variance } = ranges[metricType] ?? { base: 50, variance: 10 }

  return Array.from({ length: count }, (_, i) => ({
    station_id: stationId,
    metric_type: metricType,
    timestamp: new Date(now - (count - i) * hourMs).toISOString(),
    value: Math.round((base + (Math.random() - 0.5) * 2 * variance) * 100) / 100,
  }))
}

// Pre-generate metrics for every station + metric type combination
const metricTypes = ["temperature", "soil_moisture", "battery_level"] as const

export const mockMetrics: Record<string, ReturnType<typeof generateMetrics>> = {}

for (const station of allStations) {
  for (const type of metricTypes) {
    mockMetrics[`${station.id}:${type}`] = generateMetrics(station.id, type)
  }
}
