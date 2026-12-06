import { useState, type FormEvent } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { t } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { useApiClient } from "@/hooks/useApiClient"
import { alertKeys } from "@/hooks/useAlerts"
import { apiErrorMessage } from "@/lib/apiError"
import {
  ALERT_METRICS,
  MIN_OFFLINE_MINUTES,
  batteryHint,
  describeCondition,
  type AlertRule,
  type AlertRuleInput,
  type MetricType,
} from "@/lib/alerts"
import { Button } from "./ui/button"
import { Input } from "./ui/input"
import { Label } from "./ui/label"
import { NativeSelect } from "./ui/native-select"
import { SheetDescription, SheetHeader, SheetTitle } from "./ui/sheet"
import { Switch } from "./ui/switch"

type FormState = {
  name: string
  kind: AlertRule["kind"]
  metric: MetricType
  comparison: NonNullable<AlertRule["comparison"]>
  threshold: string
  offlineMinutes: string
  email: boolean
}

const MAX_OFFLINE_MINUTES = 7 * 24 * 60

function initialState(rule?: AlertRule): FormState {
  return {
    name: rule?.name ?? "",
    kind: rule?.kind ?? "threshold",
    metric: rule?.metric_type ?? "temperature",
    comparison: rule?.comparison ?? "below",
    threshold: rule?.threshold !== undefined ? String(rule.threshold) : "",
    offlineMinutes: String(rule?.offline_minutes ?? 60),
    email: rule ? rule.channels.includes("email") : true,
  }
}

// Returns the request body, or a message saying what still needs fixing.
function toInput(state: FormState, enabled: boolean): AlertRuleInput | string {
  const name = state.name.trim()
  if (name.length < 2 || name.length > 64) return t`Give the alert a name of 2 to 64 characters.`

  const base = { name, enabled, channels: state.email ? (["email"] as const) : [] }

  if (state.kind === "offline") {
    const minutes = Number(state.offlineMinutes)
    if (state.offlineMinutes.trim() === "" || !Number.isInteger(minutes)) return t`Enter the minutes as a whole number.`
    if (minutes < MIN_OFFLINE_MINUTES || minutes > MAX_OFFLINE_MINUTES) {
      return t`Stations report every 15 minutes, so use at least ${MIN_OFFLINE_MINUTES} minutes (and at most 7 days).`
    }
    return { ...base, channels: [...base.channels], kind: "offline", offline_minutes: minutes }
  }

  const threshold = Number(state.threshold.replace(",", "."))
  if (state.threshold.trim() === "" || !Number.isFinite(threshold)) return t`Enter the value the alert should fire at.`
  return {
    ...base,
    channels: [...base.channels],
    kind: "threshold",
    metric_type: state.metric,
    comparison: state.comparison,
    threshold,
  }
}

function AlertRuleForm({
  orchardId,
  rule,
  onDone,
}: {
  orchardId: string
  rule?: AlertRule // set when editing
  onDone: () => void
}) {
  const apiClient = useApiClient()
  const queryClient = useQueryClient()
  const { i18n } = useLingui()
  const [state, setState] = useState<FormState>(() => initialState(rule))
  const [problem, setProblem] = useState<string>()

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setState((prev) => ({ ...prev, [key]: value }))
    setProblem(undefined)
  }

  const mutation = useMutation({
    mutationFn: (input: AlertRuleInput) =>
      rule
        ? apiClient.updateAlertRule(input, { params: { ruleId: rule.id } })
        : apiClient.createAlertRule(input, { params: { orchardId } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: alertKeys.rules(orchardId) })
      onDone()
    },
    onError: (error) => setProblem(apiErrorMessage(error)),
  })

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    const input = toInput(state, rule?.enabled ?? true)
    if (typeof input === "string") {
      setProblem(input)
      return
    }
    mutation.mutate(input)
  }

  const metric = ALERT_METRICS[state.metric]
  const thresholdNumber = Number(state.threshold.replace(",", "."))
  const preview = toInput(state, true)
  const unit = metric.unit
  const condition = typeof preview === "string" ? "" : describeCondition(preview)

  return (
    <>
      <SheetHeader>
        <SheetTitle>{rule ? t`Edit alert` : t`Add alert`}</SheetTitle>
        <SheetDescription>
          <Trans>Your own alert for this orchard. It watches every station in it.</Trans>
        </SheetDescription>
      </SheetHeader>

      <form className="flex flex-col gap-5 overflow-y-auto px-4 pb-6" onSubmit={onSubmit} noValidate>
        <div className="grid gap-2">
          <Label htmlFor="alert-name">
            <Trans>Name</Trans>
          </Label>
          <Input
            id="alert-name"
            value={state.name}
            onChange={(e) => set("name", e.target.value)}
            placeholder={t`e.g. Act early on cold nights`}
          />
        </div>

        {!rule && (
          <div className="grid gap-2">
            <Label htmlFor="alert-kind">
              <Trans>Alert me when</Trans>
            </Label>
            <NativeSelect
              id="alert-kind"
              value={state.kind}
              onChange={(e) => set("kind", e.target.value as FormState["kind"])}
            >
              <option value="threshold">{t`A reading crosses a value`}</option>
              <option value="offline">{t`A station stops reporting`}</option>
            </NativeSelect>
          </div>
        )}

        {state.kind === "threshold" ? (
          <>
            <div className="grid gap-2">
              <Label htmlFor="alert-metric">
                <Trans>Reading</Trans>
              </Label>
              <NativeSelect
                id="alert-metric"
                value={state.metric}
                onChange={(e) => set("metric", e.target.value as MetricType)}
              >
                {(Object.keys(ALERT_METRICS) as MetricType[]).map((key) => (
                  <option key={key} value={key}>
                    {i18n._(ALERT_METRICS[key].label)}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-2">
                <Label htmlFor="alert-comparison">
                  <Trans comment="Label of the below/above choice: the reading IS below a value">Is</Trans>
                </Label>
                <NativeSelect
                  id="alert-comparison"
                  value={state.comparison}
                  onChange={(e) => set("comparison", e.target.value as FormState["comparison"])}
                >
                  <option value="below">{t`below`}</option>
                  <option value="above">{t`above`}</option>
                </NativeSelect>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="alert-threshold">{unit ? t`Value (${unit})` : t`Value`}</Label>
                <Input
                  id="alert-threshold"
                  type="number"
                  inputMode="decimal"
                  step={metric.step}
                  value={state.threshold}
                  onChange={(e) => set("threshold", e.target.value)}
                />
              </div>
            </div>
            {state.metric === "battery_level" && state.threshold.trim() !== "" && Number.isFinite(thresholdNumber) && (
              <p className="-mt-3 text-xs text-muted-foreground">
                {batteryHint(thresholdNumber)}
              </p>
            )}
          </>
        ) : (
          <div className="grid gap-2">
            <Label htmlFor="alert-offline">
              <Trans>No data for (minutes)</Trans>
            </Label>
            <Input
              id="alert-offline"
              type="number"
              inputMode="numeric"
              min={MIN_OFFLINE_MINUTES}
              max={MAX_OFFLINE_MINUTES}
              step={15}
              value={state.offlineMinutes}
              onChange={(e) => set("offlineMinutes", e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              <Trans>Stations report every 15 minutes.</Trans>
            </p>
          </div>
        )}

        <div className="flex items-center gap-3">
          <Switch id="alert-email" checked={state.email} onCheckedChange={(checked) => set("email", checked)} />
          <div>
            <Label htmlFor="alert-email">
              <Trans>Send me an email</Trans>
            </Label>
            <p className="text-xs text-muted-foreground">
              {state.email ? t`To the address of your account.` : t`Off: the alert only shows up here in the app.`}
            </p>
          </div>
        </div>

        {typeof preview !== "string" && (
          <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
            <Trans>
              Alerts when: <span className="font-medium">{condition}</span>
            </Trans>
          </p>
        )}

        {problem && (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}

        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? t`Saving…` : rule ? t`Save changes` : t`Add alert`}
        </Button>
      </form>
    </>
  )
}

export default AlertRuleForm
