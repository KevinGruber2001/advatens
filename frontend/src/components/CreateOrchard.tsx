import { useId } from "react"
import { z } from "zod"
import { useForm } from "react-hook-form"
import { useNavigate } from "react-router"
import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { useLocale } from "@/lib/i18n"
import { says } from "@/lib/zod"
import { apiErrorMessage } from "@/lib/apiError"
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
import { MUNICIPALITIES } from "@/twin/municipalities"
import { PARCEL_NUMBER, findMunicipality, municipalityNames, type ParcelRef } from "@/twin/southTyrol"

// The parcel is typed as a place name plus a number; the place becomes its code on submit.
const formSchema = z.object({
  name: orchardName,
  place: z
    .string(says(() => t`Pick a municipality from the list.`))
    .trim()
    .min(1),
  number: z
    .string(says(() => t`Parcel numbers look like 464 or 464/2.`))
    .trim()
    .regex(PARCEL_NUMBER),
})
type FormData = z.infer<typeof formSchema>

function CreateOrchard({ onCreated }: { onCreated?: () => void }) {
  const apiClient = useApiClient()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const listId = useId()
  const locale = useLocale()

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: "",
      place: "",
      number: "",
    },
  })

  const mutation = useMutation({
    // The server looks the parcel up and refuses one that leads to no plot, so a typo is caught here.
    mutationFn: (orchard: { name: string; parcel: ParcelRef }) => apiClient.createOrchard(orchard),
    onSuccess: async (orchard) => {
      await queryClient.invalidateQueries({ queryKey: ["orchard", "list"] })
      onCreated?.()
      navigate(`/orchard/${orchard.id}`)
    },
  })

  const onSubmit = ({ name, place, number }: FormData) => {
    const municipality = findMunicipality(place)
    if (!municipality) {
      form.setError("place", { message: t`Pick a municipality from the list.` })
      return
    }
    mutation.mutate({ name, parcel: { municipality: municipality.code, number } })
  }

  return (
    <>
      <SheetHeader>
        <SheetTitle className="mb-4">
          <Trans>Create an Orchard</Trans>
        </SheetTitle>
        <SheetDescription asChild>
          <Form {...form}>
            <form className="space-y-8" onSubmit={form.handleSubmit(onSubmit)}>
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      <Trans>Name</Trans>
                    </FormLabel>
                    <FormControl>
                      <Input {...field} />
                    </FormControl>
                    <FormDescription>
                      <Trans>The name of the orchard</Trans>
                    </FormDescription>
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
                        <FormLabel>
                          <Trans>Municipality</Trans>
                        </FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            list={listId}
                            placeholder={t({ message: "Terlan", comment: "Example of a municipality name" })}
                            autoComplete="off"
                          />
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
                        <FormLabel>
                          <Trans>Parcel</Trans>
                        </FormLabel>
                        <FormControl>
                          <Input {...field} placeholder="464/2" autoComplete="off" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                <datalist id={listId}>
                  {MUNICIPALITIES.map((m) => {
                    const { name, other } = municipalityNames(m, locale)
                    return <option key={m.code} value={name} label={other} />
                  })}
                </datalist>
                <p className="text-sm text-muted-foreground">
                  <Trans>One land-registry parcel of the orchard. Its outline and area are found from it.</Trans>
                </p>
              </div>
              {mutation.isError && <p className="text-sm text-destructive">{apiErrorMessage(mutation.error)}</p>}
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending ? t`Finding the orchard…` : t`Submit`}
              </Button>
            </form>
          </Form>
        </SheetDescription>
      </SheetHeader>
    </>
  )
}

export default CreateOrchard
