import { http, HttpResponse } from "msw"
import {
  mockOrchards,
  allStations,
  mockMetrics,
  mockAlertRules,
  mockAlertEvents,
  defaultAlertRules,
  mockMe,
  mockMembers,
  mockOrchardInvites,
  mockMyInvites,
  type MockStation,
} from "./data"
import { mockPlots } from "./plots"

type MockParcel = { municipality: number; number: string }

// Like the real server, which looks a parcel up in the provincial geodata: only known parcels lead to a plot.
const findPlot = (parcel: MockParcel) => mockPlots[`${parcel.municipality}:${parcel.number}`]
const noParcel = (parcel: MockParcel) =>
  HttpResponse.json(
    { code: 400, key: "parcel_not_found", message: `No parcel ${parcel.number} in that municipality.` },
    { status: 400 }
  )

const BASE = "http://localhost:8888"

type AlertRuleBody = Omit<(typeof mockAlertRules)[number], "id" | "orchard_id">

const rulesOf = (orchardId: unknown) => mockAlertRules.filter((r) => r.orchard_id === orchardId)

const notFound = (what: string) =>
  HttpResponse.json({ code: 404, key: "not_found", message: `${what} not found` }, { status: 404 })

// Orchards the mock user created during the session have just them as a member.
const membersOf = (orchardId: string) => (mockMembers[orchardId] ??= [mockMe])
const invitesOf = (orchardId: string) => (mockOrchardInvites[orchardId] ??= [])
const noContent = () => new HttpResponse(null, { status: 204 })

export const handlers = [
  // --- Orchards ---
  http.get(`${BASE}/orchards`, () => {
    return HttpResponse.json(mockOrchards)
  }),

  http.get(`${BASE}/orchards/:orchardId`, ({ params }) => {
    const orchard = mockOrchards.find((o) => o.id === params.orchardId)
    if (!orchard) return notFound("Orchard")
    return HttpResponse.json(orchard)
  }),

  http.post(`${BASE}/orchards`, async ({ request }) => {
    const body = (await request.json()) as { name: string; parcel?: MockParcel }
    const plot = body.parcel && findPlot(body.parcel)
    if (body.parcel && !plot) return noParcel(body.parcel)
    const newOrchard = {
      id: crypto.randomUUID(),
      role: "owner" as const,
      name: body.name,
      stations: [],
      parcel: body.parcel,
      plot,
    }
    mockOrchards.push(newOrchard)
    mockAlertRules.push(...defaultAlertRules(newOrchard.id))
    return HttpResponse.json(newOrchard, { status: 201 })
  }),

  http.patch(`${BASE}/orchards/:orchardId`, async ({ params, request }) => {
    const orchard = mockOrchards.find((o) => o.id === params.orchardId)
    if (!orchard) return notFound("Orchard")
    const body = (await request.json()) as { name?: string; parcel?: MockParcel }
    const plot = body.parcel && findPlot(body.parcel)
    if (body.parcel && !plot) return noParcel(body.parcel)
    if (body.name) orchard.name = body.name
    if (body.parcel) {
      orchard.parcel = body.parcel
      orchard.plot = plot
    }
    return HttpResponse.json(orchard)
  }),

  http.delete(`${BASE}/orchards/:orchardId`, ({ params }) => {
    const idx = mockOrchards.findIndex((o) => o.id === params.orchardId)
    if (idx === -1) return notFound("Orchard")
    mockOrchards.splice(idx, 1)
    return new HttpResponse(null, { status: 204 })
  }),

  // --- Stations by Orchard ---
  http.get(`${BASE}/orchards/:orchardId/stations`, ({ params }) => {
    const stations = allStations.filter((s) => s.orchard_id === params.orchardId)
    return HttpResponse.json(stations)
  }),

  // --- Stations ---
  http.post(`${BASE}/stations`, async ({ request }) => {
    const body = (await request.json()) as { orchard_id: string; name: string }
    const deviceId = crypto.randomUUID().replace(/-/g, "").slice(0, 16)
    const newStation: MockStation = {
      id: crypto.randomUUID(),
      orchard_id: body.orchard_id,
      name: body.name,
      device_id: deviceId,
    }
    allStations.push(newStation)
    const orchard = mockOrchards.find((o) => o.id === body.orchard_id)
    orchard?.stations?.push(newStation)
    return HttpResponse.json(
      {
        ...newStation,
        app_eui: "0000000000000000",
        app_key: crypto.randomUUID().replace(/-/g, ""), // 32 hex chars = 16 bytes
      },
      { status: 201 }
    )
  }),

  http.get(`${BASE}/stations/:stationId`, ({ params }) => {
    const station = allStations.find((s) => s.id === params.stationId)
    if (!station) return notFound("Station")
    return HttpResponse.json(station)
  }),

  http.patch(`${BASE}/stations/:stationId`, async ({ params, request }) => {
    const station = allStations.find((s) => s.id === params.stationId)
    if (!station) return notFound("Station")
    const body = (await request.json()) as { name?: string; device_id?: string }
    if (body.name) station.name = body.name
    if (body.device_id) station.device_id = body.device_id
    return HttpResponse.json(station)
  }),

  http.put(`${BASE}/stations/:stationId/location`, async ({ params, request }) => {
    const station = allStations.find((s) => s.id === params.stationId)
    if (!station) return notFound("Station")
    const body = (await request.json()) as NonNullable<MockStation["location"]>
    if (!(Math.abs(body.latitude) <= 90) || !(Math.abs(body.longitude) <= 180)) {
      return HttpResponse.json({ code: 400, key: "invalid_request", message: "coordinates out of range" }, { status: 400 })
    }
    // Replaced as a whole, like the real API: a hand-placed pin drops the
    // accuracy an earlier phone fix had.
    station.location = { latitude: body.latitude, longitude: body.longitude, accuracy_m: body.accuracy_m }
    return HttpResponse.json(station)
  }),

  http.delete(`${BASE}/stations/:stationId/location`, ({ params }) => {
    const station = allStations.find((s) => s.id === params.stationId)
    if (!station) return notFound("Station")
    delete station.location
    return new HttpResponse(null, { status: 204 })
  }),

  http.delete(`${BASE}/stations/:stationId`, ({ params }) => {
    const idx = allStations.findIndex((s) => s.id === params.stationId)
    if (idx === -1) return notFound("Station")
    allStations.splice(idx, 1)
    for (const orchard of mockOrchards) {
      const stationIdx = orchard.stations?.findIndex((s) => s.id === params.stationId) ?? -1
      if (stationIdx !== -1) orchard.stations?.splice(stationIdx, 1)
    }
    return new HttpResponse(null, { status: 204 })
  }),

  // --- Alert rules (the mock user's own) ---
  http.get(`${BASE}/orchards/:orchardId/alert-rules`, ({ params }) => {
    return HttpResponse.json(rulesOf(params.orchardId))
  }),

  http.post(`${BASE}/orchards/:orchardId/alert-rules`, async ({ params, request }) => {
    const body = (await request.json()) as AlertRuleBody
    const rule = { ...body, id: crypto.randomUUID(), orchard_id: params.orchardId as string }
    mockAlertRules.push(rule)
    return HttpResponse.json(rule, { status: 201 })
  }),

  http.put(`${BASE}/alert-rules/:ruleId`, async ({ params, request }) => {
    const idx = mockAlertRules.findIndex((r) => r.id === params.ruleId)
    if (idx === -1) return notFound("Alert rule")
    const body = (await request.json()) as AlertRuleBody
    const { id, orchard_id } = mockAlertRules[idx]
    mockAlertRules[idx] = { ...body, id, orchard_id }
    // Like the server: switching a rule off ends its open incidents.
    if (!body.enabled) {
      for (const event of mockAlertEvents) {
        if (event.rule_id === id && !event.resolved_at) event.resolved_at = new Date().toISOString()
      }
    }
    return HttpResponse.json(mockAlertRules[idx])
  }),

  http.delete(`${BASE}/alert-rules/:ruleId`, ({ params }) => {
    const idx = mockAlertRules.findIndex((r) => r.id === params.ruleId)
    if (idx === -1) return notFound("Alert rule")
    mockAlertRules.splice(idx, 1)
    for (let i = mockAlertEvents.length - 1; i >= 0; i--) {
      if (mockAlertEvents[i].rule_id === params.ruleId) mockAlertEvents.splice(i, 1)
    }
    return new HttpResponse(null, { status: 204 })
  }),

  // --- Alert incidents ---
  http.get(`${BASE}/orchards/:orchardId/alerts`, ({ params }) => {
    const ruleIds = new Set(rulesOf(params.orchardId).map((r) => r.id))
    return HttpResponse.json(mockAlertEvents.filter((e) => ruleIds.has(e.rule_id)))
  }),

  http.post(`${BASE}/me/notifications/test`, () => {
    return new HttpResponse(null, { status: 204 })
  }),

  http.put(`${BASE}/me/locale`, () => {
    return new HttpResponse(null, { status: 204 })
  }),

  // --- People: the mock user owns the orchards and manages who has access ---
  http.get(`${BASE}/orchards/:orchardId/members`, ({ params }) => {
    const orchardId = params.orchardId as string
    return HttpResponse.json({ members: membersOf(orchardId), invites: invitesOf(orchardId) })
  }),

  http.post(`${BASE}/invites`, async ({ request }) => {
    const body = (await request.json()) as { email: string; role: "viewer" | "manager"; orchard_ids: string[] }
    const email = body.email.trim().toLowerCase()
    const invited: string[] = []
    const skipped: string[] = []
    for (const orchardId of body.orchard_ids) {
      // Like the server: someone who already has access is not invited again,
      // and inviting an address twice changes the pending role.
      if (membersOf(orchardId).some((m) => m.email === email)) {
        skipped.push(orchardId)
        continue
      }
      const invites = invitesOf(orchardId)
      const existing = invites.find((i) => i.email === email)
      if (existing) existing.role = body.role
      else invites.push({ id: crypto.randomUUID(), email, role: body.role, created_at: new Date().toISOString() })
      invited.push(orchardId)
    }
    return HttpResponse.json({ invited_orchard_ids: invited, skipped_orchard_ids: skipped, email_sent: invited.length > 0 })
  }),

  http.put(`${BASE}/orchards/:orchardId/members/:userId`, async ({ params, request }) => {
    const member = membersOf(params.orchardId as string).find((m) => m.user_id === params.userId)
    if (!member || member.role === "owner") return notFound("Member")
    member.role = ((await request.json()) as { role: "viewer" | "manager" }).role
    return noContent()
  }),

  http.delete(`${BASE}/orchards/:orchardId/members/:userId`, ({ params }) => {
    const members = membersOf(params.orchardId as string)
    const idx = members.findIndex((m) => m.user_id === params.userId && m.role !== "owner")
    if (idx === -1) return notFound("Member")
    members.splice(idx, 1)
    return noContent()
  }),

  http.delete(`${BASE}/orchards/:orchardId/invites/:inviteId`, ({ params }) => {
    const invites = invitesOf(params.orchardId as string)
    const idx = invites.findIndex((i) => i.id === params.inviteId)
    if (idx === -1) return notFound("Invite")
    invites.splice(idx, 1)
    return noContent()
  }),

  http.post(`${BASE}/orchards/:orchardId/leave`, ({ params }) => {
    const idx = mockOrchards.findIndex((o) => o.id === params.orchardId && o.role !== "owner")
    if (idx === -1) return notFound("Orchard")
    mockOrchards.splice(idx, 1)
    return noContent()
  }),

  // --- Invites waiting for the mock user ---
  http.get(`${BASE}/me/invites`, () => {
    return HttpResponse.json(mockMyInvites)
  }),

  http.post(`${BASE}/me/invites/accept`, async ({ request }) => {
    const { orchard_ids } = (await request.json()) as { orchard_ids: string[] }
    for (let i = mockMyInvites.length - 1; i >= 0; i--) {
      const invite = mockMyInvites[i]
      if (!orchard_ids.includes(invite.orchard_id)) continue
      // Like the server: the new member starts with the default alerts.
      mockOrchards.push({ id: invite.orchard_id, role: invite.role, name: invite.orchard_name, stations: [] })
      mockAlertRules.push(...defaultAlertRules(invite.orchard_id))
      mockMyInvites.splice(i, 1)
    }
    return noContent()
  }),

  http.post(`${BASE}/me/invites/decline`, async ({ request }) => {
    const { orchard_ids } = (await request.json()) as { orchard_ids: string[] }
    for (let i = mockMyInvites.length - 1; i >= 0; i--) {
      if (orchard_ids.includes(mockMyInvites[i].orchard_id)) mockMyInvites.splice(i, 1)
    }
    return noContent()
  }),

  // --- Forecast ---
  // Like the real server: only an orchard with a plot or a placed station
  // has one. Three days with cold nights and a few hours of rain under cloud;
  // each orchard a little warmer than the one before, as on a slope.
  http.get(`${BASE}/orchards/:orchardId/forecast`, ({ params }) => {
    const orchard = mockOrchards.find((o) => o.id === params.orchardId)
    if (!orchard) return notFound("Orchard")
    if (!orchard.plot && !orchard.stations.some((s) => s.location)) return HttpResponse.json({ hours: [] })

    const HOUR_MS = 60 * 60 * 1000
    const warmer = 2.2 * (mockOrchards.length - 1 - mockOrchards.indexOf(orchard))
    const start = new Date()
    start.setMinutes(0, 0, 0)
    const hours = Array.from({ length: 72 }, (_, i) => {
      const time = new Date(start.getTime() + i * HOUR_MS)
      // Warmest around 15:00, coldest around 03:00.
      const warmth = Math.sin(((time.getHours() - 9) / 24) * 2 * Math.PI)
      const raining = i >= 30 && i < 37
      return {
        time: time.toISOString(),
        temperature: Math.round((4 + warmer + 6 * warmth - (raining ? 2 : 0)) * 10) / 10,
        humidity: Math.round(raining ? 95 : 65 - 20 * warmth),
        precipitation: raining ? [0.4, 1.1, 2.3, 1.8, 0.9, 0.5, 0.2][i - 30] : 0,
        wind_speed: Math.round((1.5 + warmth) * 10) / 10,
        cloud_cover: i >= 26 && i < 40 ? 100 : 15,
      }
    })
    return HttpResponse.json({ source: "open-meteo", issued_at: start.toISOString(), hours })
  }),

  // --- Metrics ---
  http.get(`${BASE}/metrics`, ({ request }) => {
    const url = new URL(request.url)
    const stationId = url.searchParams.get("station_id")
    const metricType = url.searchParams.get("metric_type")
    const startTime = url.searchParams.get("start_time")
    const endTime = url.searchParams.get("end_time")

    if (!stationId || !metricType) {
      return HttpResponse.json({ code: 400, key: "invalid_request", message: "station_id and metric_type are required" }, { status: 400 })
    }

    const key = `${stationId}:${metricType}`
    let metrics = mockMetrics[key] ?? []

    if (startTime) {
      const start = new Date(startTime).getTime()
      metrics = metrics.filter((m) => new Date(m.timestamp).getTime() >= start)
    }
    if (endTime) {
      const end = new Date(endTime).getTime()
      metrics = metrics.filter((m) => new Date(m.timestamp).getTime() <= end)
    }

    return HttpResponse.json(metrics)
  }),
]
