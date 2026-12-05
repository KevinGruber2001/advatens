// Pictures from the open geodata of the Autonomous Province of Bolzano – South Tyrol
// (catalogue: https://geonetwork1.civis.bz.it/), and the parcel a farmer names his land by.
// The orchard's outline itself comes from our own API, which looks it up when the parcel is set.
//
// The picture is drawn in Web Mercator metres (EPSG:3857).
import { MUNICIPALITIES, type Municipality } from "./municipalities"

export const ATTRIBUTION = "© Autonome Provinz Bozen – Südtirol · Orthofoto 2023 · CC BY 4.0"

const IMAGE_WMS = "https://geoservices.buergernetz.bz.it/mapproxy/ows"

const EARTH = 20037508.342789244

export type Point = [number, number]
/** A rectangle in Web Mercator metres. */
export type Rect = { minX: number; minY: number; maxX: number; maxY: number }

/** Longitude, latitude (as the API gives an outline) to Web Mercator metres. */
export function toMercator([lon, lat]: number[]): Point {
  const y = Math.log(Math.tan(((90 + lat) * Math.PI) / 360)) / Math.PI
  return [(lon / 180) * EARTH, y * EARTH]
}

/** Mercator metres per metre on the ground at a given mercator northing. */
export function stretchAt(y: number): number {
  return Math.cosh((y / EARTH) * Math.PI)
}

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

export function inside([x, y]: Point, ring: Point[]): boolean {
  let hit = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit
  }
  return hit
}

/** How a farmer names a piece of land: cadastral municipality plus parcel number, e.g. Terlan 464/2. */
export type ParcelRef = { municipality: number; number: string }

/** Land parcels are "123" or "123/4"; building parcels carry a leading dot. */
export const PARCEL_NUMBER = /^\.?\d+(\/\d+)?$/

/** The municipality typed by its German or Italian name. */
export function findMunicipality(name: string): Municipality | undefined {
  const wanted = name.trim().toLowerCase()
  return MUNICIPALITIES.find((m) => m.de.toLowerCase() === wanted || m.it.toLowerCase() === wanted)
}
