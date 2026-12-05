import { useQuery } from "@tanstack/react-query"
import { fetchMunicipalities, findPlot, type ParcelRef } from "./southTyrol"

/** The cadastral municipalities to pick from; they practically never change. */
export function useMunicipalities() {
  return useQuery({
    queryKey: ["twin", "municipalities"],
    queryFn: ({ signal }) => fetchMunicipalities(signal),
    staleTime: Infinity,
  }).data
}

/** The plot a parcel leads to. Shared, so a parcel checked in a form is not looked up again to draw it. */
export function plotQuery(ref: ParcelRef) {
  return {
    queryKey: ["twin", "plot", ref.municipality, ref.number],
    queryFn: ({ signal }: { signal: AbortSignal }) => findPlot(ref, signal),
    staleTime: Infinity,
    retry: false,
  } as const
}
