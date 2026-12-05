// Open geodata services of the Autonomous Province of Bolzano – South Tyrol.
// Catalogue: https://geonetwork1.civis.bz.it/
//
// Everything here works in Web Mercator metres (EPSG:3857), the projection the picture is drawn in.
export const ATTRIBUTION = "© Autonome Provinz Bozen – Südtirol · Orthofoto 2023 · CC BY 4.0"

const IMAGE_WMS = "https://geoservices.buergernetz.bz.it/mapproxy/ows"
const FIELDS_WFS = "https://geoservices6.civis.bz.it/geoserver/p_bz-Agriculture/ows"
const CADASTRE_WFS = "https://geoservices5.civis.bz.it/geoserver/ows"

const EARTH = 20037508.342789244

export type Point = [number, number]
/** A rectangle in Web Mercator metres. */
export type Rect = { minX: number; minY: number; maxX: number; maxY: number }

/** Mercator metres per metre on the ground at a given mercator northing. */
export function stretchAt(y: number): number {
  return Math.cosh((y / EARTH) * Math.PI)
}

// --- Pictures ---------------------------------------------------------------------------------

const IMAGE_LAYERS = {
  /** 20 cm aerial photo, flown 2023. */
  photo: "p_bz-Orthoimagery:Aerial-2023-RGB",
  /** Shaded relief of the 0.5 m laser-scan surface model: shows tree rows and nets. */
  relief: "p_bz-Elevation:DigitalElevationModel-0.5m-Hillshade",
}

/** One picture of exactly `rect`, rendered by the province's map server. */
export function imageUrl(layer: keyof typeof IMAGE_LAYERS, rect: Rect, width: number, height: number): string {
  const params = new URLSearchParams({
    service: "WMS",
    version: "1.1.1",
    request: "GetMap",
    layers: IMAGE_LAYERS[layer],
    styles: "",
    format: "image/jpeg",
    srs: "EPSG:3857",
    bbox: [rect.minX, rect.minY, rect.maxX, rect.maxY].join(","),
    width: String(width),
    height: String(height),
  })
  return `${IMAGE_WMS}?${params}`
}

// --- Lookups ----------------------------------------------------------------------------------

// The slice of GeoJSON these services return.
type Shape = { type: "Polygon"; coordinates: Point[][] } | { type: "MultiPolygon"; coordinates: Point[][][] }
type Features<P> = { features: { properties: P; geometry: Shape }[] }

async function wfs<P>(url: string, layer: string, cql: string | null, extra: Record<string, string>, signal?: AbortSignal) {
  const params = new URLSearchParams({
    service: "WFS",
    version: "2.0.0",
    request: "GetFeature",
    typeNames: layer,
    outputFormat: "application/json",
    ...extra,
  })
  if (cql) params.set("CQL_FILTER", cql)
  const res = await fetch(`${url}?${params}`, { signal })
  if (!res.ok) throw new Error("The provincial geodata service did not answer. Please try again.")
  return (await res.json()) as Features<P>
}

const outerRing = (shape: Shape) => (shape.type === "Polygon" ? shape.coordinates[0] : shape.coordinates[0][0])

export function inside([x, y]: Point, ring: Point[]): boolean {
  let hit = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit
  }
  return hit
}

/** A point guaranteed to lie inside the ring, also for L-shaped or curved parcels. */
function interiorPoint(ring: Point[]): Point {
  let area = 0
  let cx = 0
  let cy = 0
  for (let i = 0; i < ring.length - 1; i++) {
    const cross = ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]
    area += cross
    cx += (ring[i][0] + ring[i + 1][0]) * cross
    cy += (ring[i][1] + ring[i + 1][1]) * cross
  }
  const centre: Point = [cx / (3 * area), cy / (3 * area)]
  if (inside(centre, ring)) return centre
  // Otherwise take the middle of the first stretch a horizontal line through the centre spends inside.
  const crossings: number[] = []
  for (let i = 0; i < ring.length - 1; i++) {
    const [x1, y1] = ring[i]
    const [x2, y2] = ring[i + 1]
    if (y1 > centre[1] !== y2 > centre[1]) crossings.push(x1 + ((centre[1] - y1) / (y2 - y1)) * (x2 - x1))
  }
  crossings.sort((a, b) => a - b)
  return [(crossings[0] + crossings[1]) / 2, centre[1]]
}

export type Municipality = { code: number; de: string; it: string }

/** The cadastral municipalities (Katastralgemeinden) a parcel number is unique within. */
export async function fetchMunicipalities(signal?: AbortSignal): Promise<Municipality[]> {
  type Props = { CCAT_CODICE: number; CCAT_NOME_DE: string; CCAT_NOME_IT: string }
  const fc = await wfs<Props>(
    CADASTRE_WFS,
    "p_bz-Cadastre:Boundaries-CadastralMunicipalities",
    null,
    { propertyName: "CCAT_CODICE,CCAT_NOME_DE,CCAT_NOME_IT" },
    signal
  )
  const title = (name: string) => name.toLowerCase().replace(/(^|[\s.\-/(])\p{L}/gu, (c) => c.toUpperCase())
  return fc.features
    .map(({ properties: p }) => ({ code: p.CCAT_CODICE, de: title(p.CCAT_NOME_DE), it: title(p.CCAT_NOME_IT) }))
    .sort((a, b) => a.de.localeCompare(b.de))
}

/** The municipality typed by its German or Italian name. */
export function findMunicipality(municipalities: Municipality[], name: string): Municipality | undefined {
  const wanted = name.trim().toLowerCase()
  return municipalities.find((m) => m.de.toLowerCase() === wanted || m.it.toLowerCase() === wanted)
}

/** How a farmer names a piece of land: cadastral municipality plus parcel number, e.g. Terlan 464/2. */
export type ParcelRef = { municipality: number; number: string }

/** Land parcels are "123" or "123/4"; building parcels carry a leading dot. */
export const PARCEL_NUMBER = /^\.?\d+(\/\d+)?$/

/** One cultivated plot from the provincial farm register (LAFIS). */
export type Plot = {
  crop: string
  /** Hail net, foil and the like, if registered. */
  protection: string | null
  /** Square metres, as registered. */
  area: number | null
  /** Outline in Web Mercator metres. */
  ring: Point[]
}

/**
 * Finds the cultivated plot that a land-registry parcel belongs to.
 *
 * The farm register has no number a farmer would know (its ids are re-issued with every import), so
 * the parcel is looked up in the cadastre first and the plot covering it is taken from the register.
 */
export async function findPlot(ref: ParcelRef, signal?: AbortSignal): Promise<Plot> {
  if (!PARCEL_NUMBER.test(ref.number)) throw new Error("Parcel numbers look like 464 or 464/2.")
  const parcels = await wfs<object>(
    CADASTRE_WFS,
    "p_bz-Cadastre:ParcelsAggregate",
    `PART_CCAT_CODICE=${ref.municipality} AND PART_CODICE='${ref.number}'`,
    { srsName: "EPSG:25832", count: "1", propertyName: "PART_SHAPE" },
    signal
  )
  const parcel = parcels.features[0]
  if (!parcel) throw new Error(`No parcel ${ref.number} in that municipality.`)

  // The filter is evaluated in the register's own grid, the one the parcel was just fetched in.
  const [east, north] = interiorPoint(outerRing(parcel.geometry))
  type Props = { DESCRIPTION_DE: string; CULT_PROT_DE: string | null; AREA: number | null }
  const plots = await wfs<Props>(
    FIELDS_WFS,
    "p_bz-Agriculture:Fields-Used",
    `INTERSECTS(SHAPE, POINT(${east} ${north}))`,
    { srsName: "EPSG:3857", count: "1" },
    signal
  )
  const plot = plots.features[0]
  if (!plot) throw new Error("That parcel has no cultivated plot in the farm register.")
  const { DESCRIPTION_DE, CULT_PROT_DE, AREA } = plot.properties
  return { crop: DESCRIPTION_DE, protection: CULT_PROT_DE, area: AREA, ring: outerRing(plot.geometry) }
}
