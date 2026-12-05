import { useId } from "react"
import { z } from "zod"
import { useForm } from "react-hook-form"
import { useNavigate } from "react-router"
import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useApiClient } from "../hooks/useApiClient"
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import {
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "./ui/sheet"
import { orchardName } from "@/lib/orchard"
import { plotQuery, useMunicipalities } from "@/twin/queries"
import { PARCEL_NUMBER, findMunicipality, type ParcelRef } from "@/twin/southTyrol"

// The parcel is typed as a place name plus a number; the place becomes its code on submit.
const formSchema = z.object({
  name: orchardName,
  place: z.string().trim().min(1, "Pick a municipality from the list."),
  number: z.string().trim().regex(PARCEL_NUMBER, "Parcel numbers look like 464 or 464/2."),
})
type FormData = z.infer<typeof formSchema>

function CreateOrchard({ onCreated }: { onCreated?: () => void }) {
  const apiClient = useApiClient()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const municipalities = useMunicipalities()
  const listId = useId()

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: "",
      place: "",
      number: "",
    },
  })

  const mutation = useMutation({
    mutationFn: async ({ name, parcel }: { name: string; parcel: ParcelRef }) => {
      // Only a parcel that leads to a plot is saved; a typo is caught here, not on the orchard page.
      await queryClient.fetchQuery(plotQuery(parcel))
      return apiClient.createOrchard({ name, parcel })
    },
    onSuccess: async (orchard) => {
      await queryClient.invalidateQueries({ queryKey: ["orchard", "list"] })
      onCreated?.()
      navigate(`/orchard/${orchard.id}`)
    },
  })

  const onSubmit = ({ name, place, number }: FormData) => {
    const municipality = findMunicipality(municipalities ?? [], place)
    if (!municipality) {
      form.setError("place", { message: "Pick a municipality from the list." })
      return
    }
    mutation.mutate({ name, parcel: { municipality: municipality.code, number } })
  }

  return (
    <>
      <SheetHeader>
        <SheetTitle className="mb-4">Create a Orchard</SheetTitle>
        <SheetDescription asChild>
          <Form {...form}>
            <form className="space-y-8" onSubmit={form.handleSubmit(onSubmit)}>
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Name</FormLabel>
                    <FormControl>
                      <Input {...field} />
                    </FormControl>
                    <FormDescription>The name of the orchard</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <div className="space-y-2">
                <div className="flex items-start gap-3">
                  <FormField
                    control={form.control}
                    name="place"
                    render={({ field }) => (
                      <FormItem className="flex-1">
                        <FormLabel>Municipality</FormLabel>
                        <FormControl>
                          <Input {...field} list={listId} placeholder="Terlan" autoComplete="off" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="number"
                    render={({ field }) => (
                      <FormItem className="w-28">
                        <FormLabel>Parcel</FormLabel>
                        <FormControl>
                          <Input {...field} placeholder="464/2" autoComplete="off" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                <datalist id={listId}>
                  {municipalities?.map((m) => (
                    <option key={m.code} value={m.de} label={m.it} />
                  ))}
                </datalist>
                <p className="text-sm text-muted-foreground">
                  One land-registry parcel of the orchard. Its outline, crop and area are found from it.
                </p>
              </div>
              {mutation.isError && <p className="text-sm text-destructive">{mutation.error.message}</p>}
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending ? "Finding the orchard…" : "Submit"}
              </Button>
            </form>
          </Form>
        </SheetDescription>
      </SheetHeader>
    </>
  )
}

export default CreateOrchard
