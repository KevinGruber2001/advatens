import { useState } from "react"
import { Link } from "react-router"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { BellRing, Mail, Pencil, Plus, Send, Trash2 } from "lucide-react"
import { useApiClient } from "@/hooks/useApiClient"
import { alertKeys, useAlertEvents, useAlertRules } from "@/hooks/useAlerts"
import { apiErrorMessage } from "@/lib/apiError"
import {
  describeCondition,
  formatMetricValue,
  ruleToInput,
  type AlertEvent,
  type AlertRule,
  type AlertRuleInput,
} from "@/lib/alerts"
import { Badge } from "./ui/badge"
import { Button } from "./ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card"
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

function AlertRuleRow({ rule, firing, onEdit }: { rule: AlertRule; firing: boolean; onEdit: () => void }) {
  const apiClient = useApiClient()
  const queryClient = useQueryClient()
  const rulesKey = alertKeys.rules(rule.orchard_id)
  const eventsKey = alertKeys.events(rule.orchard_id)

  // The API replaces a rule as a whole, so a quick toggle sends the rule
  // back with one field changed.
  const change = useMutation({
    mutationFn: (changes: Partial<AlertRuleInput>) =>
      apiClient.updateAlertRule({ ...ruleToInput(rule), ...changes }, { params: { ruleId: rule.id } }),
    onSuccess: (updated) => {
      queryClient.setQueryData<AlertRule[]>(rulesKey, (rules) =>
        rules?.map((r) => (r.id === updated.id ? updated : r))
      )
      // Switching a rule off ends its open incidents.
      queryClient.invalidateQueries({ queryKey: eventsKey })
    },
  })

  const remove = useMutation({
    mutationFn: () => apiClient.deleteAlertRule(undefined, { params: { ruleId: rule.id } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: rulesKey })
      queryClient.invalidateQueries({ queryKey: eventsKey })
    },
  })

  const email = rule.channels.includes("email")

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
      <Switch
        checked={rule.enabled}
        disabled={change.isPending}
        onCheckedChange={(enabled) => change.mutate({ enabled })}
        aria-label={`${rule.enabled ? "Switch off" : "Switch on"} ${rule.name}`}
      />

      <div className={`min-w-0 flex-1 basis-48 ${rule.enabled ? "" : "opacity-60"}`}>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-medium">{rule.name}</span>
          {firing && (
            <Badge variant="destructive">
              <BellRing />
              Firing
            </Badge>
          )}
        </div>
        <p className="text-sm text-muted-foreground">{describeCondition(rule)}</p>
      </div>

      <div className="ml-auto flex items-center gap-1">
        <Button
          variant={email ? "secondary" : "outline"}
          size="sm"
          aria-pressed={email}
          disabled={change.isPending}
          title={
            email
              ? "This alert is emailed to you. Click to turn that off."
              : "This alert only shows up here. Click to also get an email."
          }
          className={email ? "" : "text-muted-foreground"}
          onClick={() => change.mutate({ channels: email ? [] : ["email"] })}
        >
          <Mail />
          Email {email ? "on" : "off"}
        </Button>
        <Button variant="ghost" size="icon-sm" onClick={onEdit} aria-label={`Edit ${rule.name}`} title="Edit">
          <Pencil />
        </Button>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={`Delete ${rule.name}`} title="Delete">
              <Trash2 />
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete "{rule.name}"?</AlertDialogTitle>
              <AlertDialogDescription>
                This removes your alert and its history. This can't be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={() => remove.mutate()}>Delete</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </li>
  )
}

function formatWhen(iso: string) {
  return new Date(iso).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function describeEvent(event: AlertEvent): string {
  if (event.kind === "offline") return "Stopped reporting"
  if (!event.metric_type || event.trigger_value === undefined) return ""
  const value = formatMetricValue(event.metric_type, event.trigger_value)
  if (!event.comparison || event.threshold === undefined) return value
  return `${value} (alert ${event.comparison} ${formatMetricValue(event.metric_type, event.threshold)})`
}

function AlertHistory({ orchardId }: { orchardId: string }) {
  const { data: events, isPending, isError } = useAlertEvents(orchardId)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Recent alerts</CardTitle>
        <CardDescription>What your alerts fired in this orchard, newest first.</CardDescription>
      </CardHeader>
      <CardContent>
        {isPending ? (
          <Skeleton className="h-10 w-full" />
        ) : isError ? (
          <p className="text-sm text-destructive">Recent alerts could not be loaded.</p>
        ) : events.length === 0 ? (
          <p className="text-sm text-muted-foreground">No alerts have fired yet.</p>
        ) : (
          <ul className="divide-y">
            {events.map((event) => (
              <li key={event.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm">
                {event.resolved_at ? (
                  <Badge variant="outline">Resolved</Badge>
                ) : (
                  <Badge variant="destructive">Firing</Badge>
                )}
                <div className="min-w-0 flex-1 basis-48">
                  <span className="font-medium">{event.rule_name}</span>
                  {" at "}
                  <Link to={`/station/${event.station_id}`} className="underline-offset-4 hover:underline">
                    {event.station_name}
                  </Link>
                  <p className="text-muted-foreground">{describeEvent(event)}</p>
                </div>
                <span className="text-muted-foreground">
                  {formatWhen(event.fired_at)}
                  {event.resolved_at ? ` – ${formatWhen(event.resolved_at)}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

function OrchardAlerts({ orchardId }: { orchardId: string }) {
  const apiClient = useApiClient()
  const { data: rules, isPending, isError } = useAlertRules(orchardId)
  const { data: events } = useAlertEvents(orchardId)

  // undefined = closed, "new" = adding, otherwise the rule being edited.
  const [editing, setEditing] = useState<AlertRule | "new">()
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string }>()

  const test = useMutation({
    mutationFn: () => apiClient.sendTestNotification({ channel: "email" }),
    onMutate: () => setTestResult(undefined),
    onSuccess: () =>
      setTestResult({ ok: true, text: "Test sent to the address of your account. It can take a minute to arrive." }),
    onError: (error) => setTestResult({ ok: false, text: apiErrorMessage(error) }),
  })

  const firingRules = new Set(events?.filter((e) => !e.resolved_at).map((e) => e.rule_id))

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Alerts</CardTitle>
          <CardDescription>
            Your own alerts for this orchard. Other members have theirs, so what you change here only affects you.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isPending ? (
            <div className="space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : isError ? (
            <p className="text-sm text-destructive">Alerts could not be loaded.</p>
          ) : rules.length === 0 ? (
            <p className="text-sm text-muted-foreground">You have no alerts for this orchard yet.</p>
          ) : (
            <ul className="divide-y">
              {rules.map((rule) => (
                <AlertRuleRow
                  key={rule.id}
                  rule={rule}
                  firing={firingRules.has(rule.id)}
                  onEdit={() => setEditing(rule)}
                />
              ))}
            </ul>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setEditing("new")}>
              <Plus />
              Add alert
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={test.isPending}
              onClick={() => test.mutate()}
              title="Sends you a test mail, to check that alert emails reach you."
            >
              <Send />
              {test.isPending ? "Sending…" : "Send test email"}
            </Button>
          </div>
          {testResult && (
            <p role="status" className={`mt-2 text-sm ${testResult.ok ? "text-muted-foreground" : "text-destructive"}`}>
              {testResult.text}
            </p>
          )}
        </CardContent>
      </Card>

      <AlertHistory orchardId={orchardId} />

      <Sheet open={editing !== undefined} onOpenChange={(open) => !open && setEditing(undefined)}>
        <SheetContent>
          {editing !== undefined && (
            <AlertRuleForm
              // Remount per rule so the form never shows the previous rule's values.
              key={editing === "new" ? "new" : editing.id}
              orchardId={orchardId}
              rule={editing === "new" ? undefined : editing}
              onDone={() => setEditing(undefined)}
            />
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}

export default OrchardAlerts
