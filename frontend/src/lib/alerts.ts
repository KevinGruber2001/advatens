import type z from "zod"
import type { schemas } from "generated.api"
import { batteryVoltageToPercent } from "./battery"

export type AlertRule = z.infer<typeof schemas.AlertRule>
export type AlertRuleInput = z.infer<typeof schemas.AlertRuleInput>
export type AlertEvent = z.infer<typeof schemas.AlertEvent>
export type NotificationChannel = z.infer<typeof schemas.NotificationChannel>
export type MetricType = NonNullable<AlertRule["metric_type"]>

// Offline rules need at least two missed uplinks (stations report every 15 min).
export const MIN_OFFLINE_MINUTES = 30

// Thresholds are stored in the unit the server stores the metric in, so the
// battery is in volts here even though its chart shows percent.
export const ALERT_METRICS: Record<MetricType, { label: string; unit: string; step: string }> = {
  temperature: { label: "Temperature", unit: "°C", step: "0.5" },
  soil_moisture: { label: "Soil moisture", unit: "%", step: "1" },
  battery_level: { label: "Battery voltage", unit: "V", step: "0.05" },
  humidity: { label: "Humidity", unit: "%", step: "1" },
  ph: { label: "pH", unit: "", step: "0.1" },
}

export const CHANNEL_LABELS: Record<NotificationChannel, string> = {
  email: "Email",
}

export function formatMetricValue(metric: MetricType, value: number): string {
  const { unit } = ALERT_METRICS[metric]
  const digits = metric === "battery_level" ? 2 : 1
  // parseFloat drops trailing zeros: 3.00 -> "3", 3.70 -> "3.7"
  const text = String(parseFloat(value.toFixed(digits)))
  return unit ? `${text} ${unit}` : text
}

export function batteryHint(volts: number): string {
  return `about ${Math.round(batteryVoltageToPercent(volts))} % charge`
}

function formatMinutes(minutes: number): string {
  if (minutes % 60 === 0) {
    const hours = minutes / 60
    return `${hours} hour${hours === 1 ? "" : "s"}`
  }
  return `${minutes} min`
}

type Condition = Pick<AlertRule, "kind" | "metric_type" | "comparison" | "threshold" | "offline_minutes">

// One line that reads like the rule: "Temperature below 3 °C".
export function describeCondition(rule: Condition): string {
  if (rule.kind === "offline") {
    return rule.offline_minutes === undefined ? "" : `No data for ${formatMinutes(rule.offline_minutes)}`
  }
  if (!rule.metric_type || !rule.comparison || rule.threshold === undefined) {
    return ""
  }
  return `${ALERT_METRICS[rule.metric_type].label} ${rule.comparison} ${formatMetricValue(rule.metric_type, rule.threshold)}`
}

// A rule as the body of an update: the API replaces a rule as a whole.
export function ruleToInput(rule: AlertRule): AlertRuleInput {
  return {
    name: rule.name,
    kind: rule.kind,
    metric_type: rule.metric_type,
    comparison: rule.comparison,
    threshold: rule.threshold,
    offline_minutes: rule.offline_minutes,
    channels: rule.channels,
    enabled: rule.enabled,
  }
}
