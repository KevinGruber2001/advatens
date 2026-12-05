// Everything here pulls in MapLibre (~1 MB). Only import it from the lazily
// loaded map components; map-free helpers live in ./geo.
import { setWorkerUrl, type StyleSpecification } from "maplibre-gl"
// MapLibre resolves its worker relative to its own module URL, which a
// bundler rewrites — hand it the emitted worker URL instead. `?worker&url`
// (rather than plain `?url`) makes Vite emit it as a hashed .js file: nginx
// only serves .mjs with a JavaScript MIME type in recent versions, and a
// module worker refuses to start without one.
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url"
import "maplibre-gl/dist/maplibre-gl.css"

setWorkerUrl(workerUrl)

// Satellite imagery, because street maps are blank on farmland. The provider
// is a deployment decision (cost, terms of use), so both values can be
// overridden at build time; the default is Esri World Imagery.
const TILE_URL =
  import.meta.env.VITE_MAP_TILE_URL ||
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
const TILE_ATTRIBUTION =
  import.meta.env.VITE_MAP_TILE_ATTRIBUTION ||
  "Imagery © Esri, Maxar, Earthstar Geographics"

// Imagery tiles thin out past this zoom in rural areas; MapLibre upscales
// the deepest available tile beyond it, so the map can still zoom to row level.
const TILE_MAX_ZOOM = 18
export const MAP_MAX_ZOOM = 20

export const satelliteStyle: StyleSpecification = {
  version: 8,
  sources: {
    imagery: {
      type: "raster",
      tiles: [TILE_URL],
      tileSize: 256,
      maxzoom: TILE_MAX_ZOOM,
      attribution: TILE_ATTRIBUTION,
    },
  },
  layers: [{ id: "imagery", type: "raster", source: "imagery" }],
}
