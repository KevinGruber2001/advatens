import { useState } from "react"
import { Link } from "react-router"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Plus } from "lucide-react"
import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { useApiClient } from "@/hooks/useApiClient"
import { alertKeys, useAlertEvents, useAlertRules } from "@/hooks/useAlerts"
import { apiErrorMessage } from "@/lib/apiError"
import { useFormat } from "@/lib/format"
import { useLocale } from "@/lib/i18n"
import {
  describeCondition,
  formatMetricValue,
  ruleToInput,
  type AlertEvent,
  type AlertRule,
  type AlertRuleInput,
} from "@/lib/alerts"
import { cn } from "@/lib/utils"
import { ACTION, DETAIL, PANEL, Pill, Section } from "@/tabs/Page"
import { Button } from "./ui/button"
import { Sheet, SheetContent } from "./ui/sheet"
import { Skeleton } from "./ui/skeleton"
import { Switch } from "./ui/switch"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "./ui/alert-dialog"
import AlertRuleForm from "./AlertRuleForm"

/** One alert: what it watches and whether it is on. A tap on its text opens it for editing. */
function AlertRuleRow({ rule, firing, onEdit }: { rule: AlertRule; firing: boolean; onEdit: () => void }) {
  const apiClient = useApiClient()
  const queryClient = useQueryClient()
  useLocale()
  const name = rule.name
  const condition = describeCondition(rule)

  // The API replaces a rule as a whole, so a quick toggle sends the rule
  // back with one field changed.
  const change = useMutation({
    mutationFn: (changes: Partial<AlertRuleInput>) =>
      apiClient.updateAlertRule({ ...ruleToInput(rule), ...changes }, { params: { ruleId: rule.id } }),
    onSuccess: (updated) => {
      queryClient.setQueryData<AlertRule[]>(alertKeys.rules(rule.orchard_id), (rules) =>
        rules?.map((r) => (r.id === updated.id ? updated : r))
      )
      // Switching a rule off ends its open incidents.
      queryClient.invalidateQueries({ queryKey: alertKeys.events(rule.orchard_id) })
    },
  })

  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <button type="button" onClick={onEdit} title={t`Edit`} className={cn("min-w-0 flex-1 text-left", !rule.enabled && "opacity-60")}>
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="text-sm/5 font-semibold">{name}</span>
          {firing && (
            <Pill tone="alarm">
              <Trans>Firing</Trans>
            </Pill>
          )}
        </span>
        <span className={cn("block", DETAIL)}>
          {rule.channels.includes("email") ? t`${condition} · Email on` : t`${condition} · Email off`}
        </span>
      </button>
      <Switch
        checked={rule.enabled}
        disabled={change.isPending}
        onCheckedChange={(enabled) => change.mutate({ enabled })}
        aria-label={rule.enabled ? t`Switch off ${name}` : t`Switch on ${name}`}
      />
    </li>
  )
}

/** Deleting sits with editing: it is rare, and should not be one slip away in the list. */
function DeleteAlert({ rule, onDone }: { rule: AlertRule; onDone: () => void }) {
  const apiClient = useApiClient()
  const queryClient = useQueryClient()
  const name = rule.name

  const remove = useMutation({
    mutationFn: () => apiClient.deleteAlertRule(undefined, { params: { ruleId: rule.id } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: alertKeys.rules(rule.orchard_id) })
      queryClient.invalidateQueries({ queryKey: alertKeys.events(rule.orchard_id) })
      onDone()
    },
  })

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" className="mx-4 mb-4 text-destructive hover:text-destructive" disabled={remove.isPending}>
          <Trans>Delete alert</Trans>
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            <Trans>Delete "{name}"?</Trans>
          </AlertDialogTitle>
          <AlertDialogDescription>
            <Trans>This removes your alert and its history. This can't be undone.</Trans>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>
            <Trans>Cancel</Trans>
          </AlertDialogCancel>
          <AlertDialogAction onClick={() => remove.mutate()}>
            <Trans>Delete</Trans>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function describeEvent(event: AlertEvent): string {
  if (event.kind === "offline") return t`Stopped reporting`
  if (!event.metric_type || event.trigger_value === undefined) return ""
  const value = formatMetricValue(event.metric_type, event.trigger_value)
  if (!event.comparison || event.threshold === undefined) return value
  const limit = formatMetricValue(event.metric_type, event.threshold)
  return event.comparison === "below" ? t`${value} (alert below ${limit})` : t`${value} (alert above ${limit})`
}

/** What the alerts fired in this orchard, newest first. */
function AlertHistory({ events }: { events: AlertEvent[] }) {
  const format = useFormat()

  return (
    <Section title={<Trans>Recent alerts</Trans>}>
      <ul className={cn(PANEL, "divide-y")}>
        {events.map((event) => {
          const ruleName = event.rule_name
          const stationName = event.station_name
          return (
            <li key={event.id}>
              <Link to={`/station/${event.station_id}`} className="block px-4 py-3">
                <span className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate text-sm/5 font-semibold">{t`${ruleName} at ${stationName}`}</span>
                  {event.resolved_at ? (
                    <Pill tone="quiet">
                      <Trans>Resolved</Trans>
                    </Pill>
                  ) : (
                    <Pill tone="alarm">
                      <Trans>Firing</Trans>
                    </Pill>
                  )}
                </span>
                <span className={cn("block", DETAIL)}>{describeEvent(event)}</span>
                <span className={cn("block", DETAIL)}>
                  {format.dateTime(event.fired_at)}
                  {event.resolved_at ? ` – ${format.dateTime(event.resolved_at)}` : ""}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </Section>
  )
}

/** The signed-in member's own alerts for an orchard, and what they fired. */
function OrchardAlerts({ orchardId }: { orchardId: string }) {
  const apiClient = useApiClient()
  const { data: rules, isPending, isError } = useAlertRules(orchardId)
  const { data: events } = useAlertEvents(orchardId)
  useLocale()

  // undefined = closed, "new" = adding, otherwise the rule being edited.
  const [editing, setEditing] = useState<AlertRule | "new">()
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string }>()

  const test = useMutation({
    mutationFn: () => apiClient.sendTestNotification({ channel: "email" }),
    onMutate: () => setTestResult(undefined),
    onSuccess: () =>
      setTestResult({ ok: true, text: t`Test sent to the address of your account. It can take a minute to arrive.` }),
    onError: (error) => setTestResult({ ok: false, text: apiErrorMessage(error) }),
  })

  const firingRules = new Set(events?.filter((e) => !e.resolved_at).map((e) => e.rule_id))

  return (
    <>
      <Section
        title={<Trans>Alerts</Trans>}
        action={
          <button type="button" className={ACTION} onClick={() => setEditing("new")}>
            <Plus className="size-3.5" aria-hidden />
            <Trans>Add alert</Trans>
          </button>
        }
      >
        {isPending ? (
          <Skeleton className="h-28 w-full rounded-xl" />
        ) : isError ? (
          <p className={cn(PANEL, "px-4 py-3 text-sm text-destructive")}>
            <Trans>Alerts could not be loaded.</Trans>
          </p>
        ) : rules.length === 0 ? (
          <p className={cn(PANEL, "px-4 py-3 text-sm text-muted-foreground")}>
            <Trans>You have no alerts for this orchard yet.</Trans>
          </p>
        ) : (
          <ul className={cn(PANEL, "divide-y")}>
            {rules.map((rule) => (
              <AlertRuleRow key={rule.id} rule={rule} firing={firingRules.has(rule.id)} onEdit={() => setEditing(rule)} />
            ))}
          </ul>
        )}
        <p className="px-0.5 text-xs/[18px] text-muted-foreground">
          <Trans>Your own alerts for this orchard. Other members have theirs, so what you change here only affects you.</Trans>{" "}
          <button
            type="button"
            className="font-semibold text-primary disabled:opacity-60"
            disabled={test.isPending}
            onClick={() => test.mutate()}
            title={t`Sends you a test mail, to check that alert emails reach you.`}
          >
            {test.isPending ? t`Sending…` : t`Send test email`}
          </button>
        </p>
        {testResult && (
          <p role="status" className={cn("px-0.5 text-xs/[18px]", testResult.ok ? "text-muted-foreground" : "text-destructive")}>
            {testResult.text}
          </p>
        )}
      </Section>

      {!!events?.length && <AlertHistory events={events} />}

      <Sheet open={editing !== undefined} onOpenChange={(open) => !open && setEditing(undefined)}>
        <SheetContent>
          {editing !== undefined && (
            <>
              <AlertRuleForm
                // Remount per rule so the form never shows the previous rule's values.
                key={editing === "new" ? "new" : editing.id}
                orchardId={orchardId}
                rule={editing === "new" ? undefined : editing}
                onDone={() => setEditing(undefined)}
              />
              {editing !== "new" && <DeleteAlert rule={editing} onDone={() => setEditing(undefined)} />}
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  )
}

export default OrchardAlerts
