import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react"
import { Link } from "react-router"
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query"
import { Droplets, LoaderCircle, MapPin, Thermometer } from "lucide-react"
import { useApiClient } from "@/hooks/useApiClient"
import { cn } from "@/lib/utils"
import { demoStationPositions } from "./demo"
import { plotQuery, useMunicipalities } from "./queries"
import {
  ATTRIBUTION,
  PARCEL_NUMBER,
  findMunicipality,
  imageUrl,
  stretchAt,
  type Municipality,
  type ParcelRef,
  type Plot,
  type Point,
  type Rect,
} from "./southTyrol"

type Station = { id: string; name: string }
type Reading = { temperature?: number; moisture?: number }
type Size = { width: number; height: number }

const ACCENT = "#7cf5b5"
/** Width the info panel covers on wide screens, so the plot is centred in what is left. */
const PANEL_INSET = 304
/** The photo's native resolution on the ground, and the largest picture the server will render. */
const PHOTO_METRES_PER_PIXEL = 0.2
const MAX_IMAGE_SIDE = 2400

function moistureColor(value: number | undefined) {
  if (value === undefined) return "#9aa4b2"
  if (value < 38) return "#ffb54a"
  if (value < 52) return ACCENT
  return "#5ac8ff"
}

/** The visible rectangle: the plot plus a little of its surroundings, in the box's proportions. */
function frame(ring: Point[], size: Size, insetLeft: number): Rect {
  const xs = ring.map((p) => p[0])
  const ys = ring.map((p) => p[1])
  const [w, e, s, n] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const margin = Math.max(0.14 * Math.max(e - w, n - s), 16 * stretchAt((s + n) / 2))
  const free = size.width - insetLeft
  const perPixel = Math.max((e - w + 2 * margin) / free, (n - s + 2 * margin) / size.height)
  const minX = (w + e) / 2 - (insetLeft + free / 2) * perPixel
  const maxY = (s + n) / 2 + (size.height / 2) * perPixel
  return { minX, maxX: minX + size.width * perPixel, minY: maxY - size.height * perPixel, maxY }
}

/** Pixel size to request: the photo's full detail, at least the screen's, within the server's limit. */
function imageSize(rect: Rect, size: Size): Size {
  const groundWidth = (rect.maxX - rect.minX) / stretchAt((rect.minY + rect.maxY) / 2)
  const density = Math.min(window.devicePixelRatio || 1, 2)
  const wanted = Math.max(groundWidth / PHOTO_METRES_PER_PIXEL, size.width * density)
  const tall = size.height / size.width
  const width = Math.min(wanted, MAX_IMAGE_SIDE, MAX_IMAGE_SIDE / tall)
  return { width: Math.round(width), height: Math.round(width * tall) }
}

/** A round distance whose bar comes out roughly 90 px long. */
function scaleBar(metresPerPixel: number) {
  const metres = [5, 10, 20, 25, 50, 100, 200, 250, 500].find((m) => m / metresPerPixel >= 70) ?? 1000
  return { metres, pixels: metres / metresPerPixel }
}

/** The box's size, settled: resizing does not request a new picture for every pixel. */
function useSize() {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<Size | null>(null)
  useEffect(() => {
    const box = ref.current
    if (!box) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const measure = () => setSize({ width: box.clientWidth, height: box.clientHeight })
    const observer = new ResizeObserver(() => {
      clearTimeout(timer)
      timer = setTimeout(measure, 200)
    })
    measure()
    observer.observe(box)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
    }
  }, [])
  return [ref, size] as const
}

function useLatestReadings(stations: Station[]): Record<string, Reading> {
  const apiClient = useApiClient()
  const types = ["temperature", "soil_moisture"] as const
  const results = useQueries({
    queries: stations.flatMap((s) =>
      types.map((type) => ({
        // Same key as useMetrics, so the charts below share these requests.
        queryKey: ["metric", "list", s.id, type, undefined, undefined],
        queryFn: () => apiClient.getMetrics({ queries: { station_id: s.id, metric_type: type } }),
      }))
    ),
  })
  const latest = (i: number) => results[i]?.data?.at(-1)?.value
  return Object.fromEntries(
    stations.map((s, i) => [s.id, { temperature: latest(i * 2), moisture: latest(i * 2 + 1) }])
  )
}

function ParcelForm({
  municipalities,
  initial,
  busy,
  error,
  onSubmit,
}: {
  municipalities: Municipality[]
  initial: ParcelRef | undefined
  busy: boolean
  error: string | null
  onSubmit: (ref: ParcelRef) => void
}) {
  const listId = useId()
  const [place, setPlace] = useState(() => municipalities.find((m) => m.code === initial?.municipality)?.de ?? "")
  const [number, setNumber] = useState(initial?.number ?? "")
  const [problem, setProblem] = useState<string | null>(null)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const municipality = findMunicipality(municipalities, place)
    const parcel = number.replace(/\s+/g, "")
    if (!municipality) return setProblem("Pick a municipality from the list.")
    if (!PARCEL_NUMBER.test(parcel)) return setProblem("Parcel numbers look like 464 or 464/2.")
    setProblem(null)
    onSubmit({ municipality: municipality.code, number: parcel })
  }

  const field =
    "h-9 w-full rounded-lg border border-white/10 bg-white/5 px-3 text-sm text-white outline-none placeholder:text-white/35 focus:border-white/40"
  return (
    <form onSubmit={submit} className="space-y-2">
      <div className="flex gap-2">
        <input
          className={field}
          list={listId}
          value={place}
          onChange={(e) => setPlace(e.target.value)}
          placeholder="Municipality"
          aria-label="Cadastral municipality"
        />
        <datalist id={listId}>
          {municipalities.map((m) => (
            <option key={m.code} value={m.de} label={m.it} />
          ))}
        </datalist>
        <input
          className={cn(field, "w-24 shrink-0")}
          value={number}
          onChange={(e) => setNumber(e.target.value)}
          placeholder="464/2"
          inputMode="numeric"
          aria-label="Parcel number"
        />
      </div>
      <button
        type="submit"
        disabled={busy}
        className="flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-white text-sm font-medium text-black transition-opacity disabled:opacity-60"
      >
        {busy && <LoaderCircle className="size-4 animate-spin" />}
        Show orchard
      </button>
      {(problem ?? error) && <p className="text-xs text-[#ffb54a]">{problem ?? error}</p>}
    </form>
  )
}

/** The picture itself: photo, plot outline and stations, all drawn for one fixed rectangle. */
function Picture({
  plot,
  size,
  inset,
  stations,
  readings,
}: {
  plot: Plot
  size: Size
  inset: number
  stations: Station[]
  readings: Record<string, Reading>
}) {
  const rect = useMemo(() => frame(plot.ring, size, inset), [plot, size, inset])
  const pixels = useMemo(() => imageSize(rect, size), [rect, size])
  const photo = imageUrl("photo", rect, pixels.width, pixels.height)
  const relief = imageUrl("relief", rect, pixels.width, pixels.height)
  const [shown, setShown] = useState<string | null>(null)

  const perPixel = (rect.maxX - rect.minX) / size.width
  const toScreen = ([x, y]: Point): Point => [(x - rect.minX) / perPixel, (rect.maxY - y) / perPixel]
  const outline = plot.ring.map(toScreen)
  const path = `M${outline.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L")}Z`
  const pins = useMemo(() => demoStationPositions(plot.ring, stations.length), [plot, stations.length])
  const groundPerPixel = perPixel / stretchAt((rect.minY + rect.maxY) / 2)
  const bar = scaleBar(groundPerPixel)
  const glowId = useId()

  return (
    <>
      <img
        src={photo}
        alt="Aerial photo of the orchard"
        onLoad={() => setShown(photo)}
        className={cn(
          "absolute inset-0 size-full object-cover transition-[opacity,transform] duration-1000 ease-out",
          shown === photo ? "scale-100 opacity-100" : "scale-[1.03] opacity-0"
        )}
        style={{ filter: "saturate(1.2) contrast(1.1) brightness(1.04)" }}
      />
      {/* The laser-scan relief, blended in softly, sharpens every tree row. */}
      <img
        src={relief}
        alt=""
        className={cn(
          "absolute inset-0 size-full object-cover mix-blend-soft-light transition-opacity duration-1000",
          shown === photo ? "opacity-35" : "opacity-0"
        )}
      />

      <svg
        viewBox={`0 0 ${size.width} ${size.height}`}
        preserveAspectRatio="xMidYMid slice"
        className={cn("absolute inset-0 size-full transition-opacity duration-700", shown === photo ? "opacity-100" : "opacity-0")}
      >
        <defs>
          <filter id={glowId} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="7" />
          </filter>
          <radialGradient id={`${glowId}-edge`} cx="50%" cy="50%" r="75%">
            <stop offset="55%" stopColor="#04080f" stopOpacity="0" />
            <stop offset="100%" stopColor="#04080f" stopOpacity="0.75" />
          </radialGradient>
        </defs>
        <style>{`@keyframes twin-draw { from { stroke-dashoffset: 1 } to { stroke-dashoffset: 0 } }`}</style>
        {/* Everything but the plot is dimmed, so the orchard stands out. */}
        <path d={`M0 0H${size.width}V${size.height}H0Z${path}`} fillRule="evenodd" fill="#04080f" fillOpacity="0.42" />
        <rect width={size.width} height={size.height} fill={`url(#${glowId}-edge)`} />
        {pins.map((pin, i) => {
          const [x, y] = toScreen(pin)
          const color = moistureColor(readings[stations[i].id]?.moisture)
          return (
            <circle key={stations[i].id} cx={x} cy={y} r={24 / groundPerPixel} fill={color} fillOpacity="0.28" filter={`url(#${glowId})`} />
          )
        })}
        <path d={path} fill="none" stroke={ACCENT} strokeWidth="9" strokeOpacity="0.7" filter={`url(#${glowId})`} />
        <path
          d={path}
          fill="none"
          stroke={ACCENT}
          strokeWidth="2"
          strokeLinejoin="round"
          pathLength={1}
          strokeDasharray="1"
          style={shown === photo ? { animation: "twin-draw 1.6s ease-out both" } : { strokeDashoffset: 1 }}
        />
      </svg>

      {shown === photo &&
        pins.map((pin, i) => {
          const station = stations[i]
          const reading = readings[station.id] ?? {}
          const [x, y] = toScreen(pin)
          const color = moistureColor(reading.moisture)
          return (
            <Link
              key={station.id}
              to={`/station/${station.id}`}
              className="absolute flex -translate-x-1/2 -translate-y-full flex-col items-center"
              style={{ left: `${(x / size.width) * 100}%`, top: `calc(${(y / size.height) * 100}% + 6px)` }}
            >
              <span className="flex items-center gap-2 rounded-full border border-white/15 bg-[#0a1017]/80 px-2.5 py-1 text-[11px] whitespace-nowrap text-white shadow-lg shadow-black/40 backdrop-blur-md">
                <span className="font-medium">{station.name.replace(/ Sensor$/, "")}</span>
                {reading.temperature !== undefined && (
                  <span className="text-white/65 tabular-nums">{reading.temperature.toFixed(1)}°</span>
                )}
                {reading.moisture !== undefined && (
                  <span className="tabular-nums" style={{ color }}>
                    {reading.moisture.toFixed(0)}%
                  </span>
                )}
              </span>
              <span className="h-5 w-px bg-gradient-to-b from-white/70 to-white/10" />
              <span className="relative flex size-3">
                <span className="absolute inline-flex size-full animate-ping rounded-full opacity-70" style={{ backgroundColor: color }} />
                <span className="relative inline-flex size-3 rounded-full ring-2 ring-white/85" style={{ backgroundColor: color }} />
              </span>
            </Link>
          )
        })}

      {shown !== photo && (
        <div className="absolute inset-0 flex items-center justify-center text-white/50">
          <LoaderCircle className="size-5 animate-spin" />
        </div>
      )}

      <div className="absolute right-4 bottom-3 left-4 flex items-end justify-between gap-4 text-[10px] text-white/55">
        <div className="hidden flex-col gap-1 md:flex" style={{ marginLeft: inset ? inset - 16 : 0 }}>
          <span className="tabular-nums">{bar.metres} m</span>
          <span className="h-1 rounded-full border-x border-b border-white/60" style={{ width: bar.pixels }} />
        </div>
        <span className="ml-auto text-right">{ATTRIBUTION}</span>
      </div>
    </>
  )
}

const glass = "border border-white/10 bg-[#0a1017]/70 text-white shadow-xl shadow-black/30 backdrop-blur-xl"

export default function FieldTwin({
  orchardId,
  parcel,
  canEdit,
  stations,
}: {
  orchardId: string
  /** The orchard's saved parcel, if it has one yet. */
  parcel?: ParcelRef
  /** Whether the caller's role lets them set the parcel (viewers may not). */
  canEdit: boolean
  stations: Station[]
}) {
  const apiClient = useApiClient()
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [box, size] = useSize()

  const municipalities = useMunicipalities()
  // Without a parcel there is nothing to look up and the query stays idle.
  const lookup = useQuery({ ...plotQuery(parcel ?? { municipality: 0, number: "" }), enabled: !!parcel })
  const plot = lookup.data
  const readings = useLatestReadings(stations)

  const change = useMutation({
    mutationFn: async (ref: ParcelRef) => {
      // Only a parcel that leads to a plot is saved, so a typo leaves the picture as it was.
      await queryClient.fetchQuery(plotQuery(ref))
      await apiClient.updateOrchard({ parcel: ref }, { params: { orchardId } })
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["orchard", "list"] })
      setEditing(false)
    },
  })

  const toggleForm = () => {
    change.reset()
    setEditing(!editing)
  }

  const wide = !!size && size.width >= 768
  const place = municipalities?.find((m) => m.code === parcel?.municipality)?.de
  const problem = change.error ?? lookup.error
  const form = municipalities && (
    <ParcelForm
      municipalities={municipalities}
      initial={parcel}
      busy={change.isPending}
      error={problem ? problem.message : null}
      onSubmit={(ref) => change.mutate(ref)}
    />
  )

  return (
    <div className="overflow-hidden rounded-xl border bg-[#060a10] text-white">
      <div ref={box} className="relative h-[420px] overflow-hidden md:h-[560px]">
        {plot && size && <Picture plot={plot} size={size} inset={wide ? PANEL_INSET : 0} stations={stations} readings={readings} />}

        {!plot && (
          <div className="absolute inset-0 flex items-center justify-center bg-[radial-gradient(circle_at_50%_40%,#12202b,#060a10_70%)] p-6">
            {lookup.isFetching ? (
              <div className="flex items-center gap-2 text-sm text-white/60">
                <LoaderCircle className="size-4 animate-spin" />
                Finding the orchard…
              </div>
            ) : (
              <div className={cn(glass, "w-full max-w-sm rounded-2xl p-5")}>
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <MapPin className="size-4" style={{ color: ACCENT }} />
                  Show this orchard from above
                </div>
                {canEdit ? (
                  <>
                    <p className="mt-1 mb-4 text-xs leading-relaxed text-white/55">
                      Enter one land-registry parcel of the orchard. Its outline, crop and area are found automatically.
                    </p>
                    {form ?? <LoaderCircle className="size-4 animate-spin text-white/50" />}
                  </>
                ) : (
                  <p className="mt-1 text-xs leading-relaxed text-white/55">
                    {problem ? problem.message : "No land-registry parcel has been set for this orchard yet."} Its owner
                    or a manager can set one.
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {plot && wide && (
          <div className={cn(glass, "absolute top-4 left-4 w-[272px] rounded-2xl p-4")}>
            <div className="text-lg leading-tight font-semibold">
              {plot.crop}
              {plot.protection ? ` · ${plot.protection}` : ""}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg bg-white/5 px-3 py-2">
                <div className="text-white/50">Area</div>
                <div className="text-sm font-medium tabular-nums">{plot.area ? (plot.area / 10000).toFixed(2) : "–"} ha</div>
              </div>
              <button
                type="button"
                onClick={toggleForm}
                disabled={!canEdit}
                title={canEdit ? "Change the parcel" : undefined}
                className="rounded-lg bg-white/5 px-3 py-2 text-left transition-colors enabled:hover:bg-white/10"
              >
                <div className="text-white/50">Parcel</div>
                <div className="truncate text-sm font-medium tabular-nums">
                  {place ?? "…"} {parcel?.number}
                </div>
              </button>
            </div>
            {editing && <div className="mt-3">{form}</div>}

            <div className="mt-4 space-y-1">
              {stations.map((s) => {
                const r = readings[s.id] ?? {}
                return (
                  <Link
                    key={s.id}
                    to={`/station/${s.id}`}
                    className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs transition-colors hover:bg-white/10"
                  >
                    <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: moistureColor(r.moisture) }} />
                    <span className="min-w-0 flex-1 truncate">{s.name}</span>
                    <span className="flex items-center gap-1 text-white/65 tabular-nums">
                      <Thermometer className="size-3" />
                      {r.temperature?.toFixed(1) ?? "–"}°
                    </span>
                    <span className="flex w-11 items-center justify-end gap-1 tabular-nums">
                      <Droplets className="size-3 text-white/65" />
                      {r.moisture?.toFixed(0) ?? "–"}%
                    </span>
                  </Link>
                )
              })}
            </div>

            <div className={cn("mt-3 items-center gap-3 border-t border-white/10 pt-3 text-[10px] text-white/50", stations.length ? "flex" : "hidden")}>
              <span>Soil moisture</span>
              {[
                ["#ffb54a", "dry"],
                [ACCENT, "good"],
                ["#5ac8ff", "wet"],
              ].map(([color, label]) => (
                <span key={label} className="flex items-center gap-1">
                  <span className="size-1.5 rounded-full" style={{ backgroundColor: color }} />
                  {label}
                </span>
              ))}
            </div>
            {stations.length > 0 && (
              <div className="mt-2 text-[10px] leading-snug text-white/35">
                Prototype: station positions are placeholders.
              </div>
            )}
          </div>
        )}
      </div>

      {plot && !wide && (
        <div className="space-y-3 border-t border-white/10 p-4">
          <div className="flex items-baseline justify-between gap-3">
            <div className="font-semibold">
              {plot.crop}
              {plot.protection ? ` · ${plot.protection}` : ""}
            </div>
            <div className="text-sm text-white/60 tabular-nums">{plot.area ? (plot.area / 10000).toFixed(2) : "–"} ha</div>
          </div>
          <button
            type="button"
            onClick={toggleForm}
            disabled={!canEdit}
            className="text-xs text-white/60 underline-offset-2 enabled:hover:underline"
          >
            Parcel {place ?? "…"} {parcel?.number}
            {canEdit && " · change"}
          </button>
          {editing && form}
        </div>
      )}
    </div>
  )
}
