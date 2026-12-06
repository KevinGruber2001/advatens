import type z from "zod"
import type { schemas } from "generated.api"
import { i18n, type MessageDescriptor } from "@lingui/core"
import { msg, plural, t } from "@lingui/core/macro"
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
// Labels are translated where they are shown: i18n._(ALERT_METRICS[metric].label).
export const ALERT_METRICS: Record<MetricType, { label: MessageDescriptor; unit: string; step: string }> = {
  temperature: { label: msg`Temperature`, unit: "°C", step: "0.5" },
  soil_moisture: { label: msg`Soil moisture`, unit: "%", step: "1" },
  battery_level: { label: msg`Battery voltage`, unit: "V", step: "0.05" },
  humidity: { label: msg`Humidity`, unit: "%", step: "1" },
  ph: { label: msg`pH`, unit: "", step: "0.1" },
}

export const CHANNEL_LABELS: Record<NotificationChannel, MessageDescriptor> = {
  email: msg`Email`,
}

export function formatMetricValue(metric: MetricType, value: number): string {
  const { unit } = ALERT_METRICS[metric]
  const digits = metric === "battery_level" ? 2 : 1
  // No minimum of decimals, so trailing zeros are dropped: 3.00 -> "3", 3.70 -> "3.7".
  // `|| 0` turns a reading that rounds to -0 into plain zero.
  const text = (Number(value.toFixed(digits)) || 0).toLocaleString(i18n.locale, { maximumFractionDigits: digits })
  return unit ? `${text} ${unit}` : text
}

/** "3.6 V is about 5 % charge." */
export function batteryHint(volts: number): string {
  const voltage = formatMetricValue("battery_level", volts)
  const charge = Math.round(batteryVoltageToPercent(volts))
  return t`${voltage} is about ${charge} % charge.`
}

type Condition = Pick<AlertRule, "kind" | "metric_type" | "comparison" | "threshold" | "offline_minutes">

// One line that reads like the rule: "Temperature below 3 °C".
export function describeCondition(rule: Condition): string {
  if (rule.kind === "offline") {
    const minutes = rule.offline_minutes
    if (minutes === undefined) return ""
    if (minutes % 60 !== 0) return t`No data for ${minutes} min`
    const hours = minutes / 60
    return plural(hours, { one: "No data for # hour", other: "No data for # hours" })
  }
  if (!rule.metric_type || !rule.comparison || rule.threshold === undefined) {
    return ""
  }
  const label = i18n._(ALERT_METRICS[rule.metric_type].label)
  const value = formatMetricValue(rule.metric_type, rule.threshold)
  return rule.comparison === "below" ? t`${label} below ${value}` : t`${label} above ${value}`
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
