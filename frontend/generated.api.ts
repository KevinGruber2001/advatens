import { makeApi, Zodios, type ZodiosOptions } from "@zodios/core";
import { z } from "zod";

type Orchard = {
  id: string;
  role: OrchardRole;
  name: string;
  stations?: Array<Station> | undefined;
  parcel?: Parcel | undefined;
  plot?: Plot | undefined;
};
type OrchardRole = "viewer" | "manager" | "owner";
type Station = {
  id: string;
  orchard_id: string;
  name: string;
  device_id: string;
  location?: StationLocation | undefined;
};
type StationLocation = {
  latitude: number;
  longitude: number;
  accuracy_m?: number | undefined;
};
type Parcel = {
  municipality: number;
  number: string;
};
type Plot = {
  outline: Array<Array<number>>;
  area?: number | undefined;
};
type OrchardCreate = {
  name: string;
  parcel?: Parcel | undefined;
};
type OrchardUpdate = Partial<{
  name: string;
  parcel: Parcel;
}>;
type Forecast = {
  source?: string | undefined;
  issued_at?: string | undefined;
  hours: Array<ForecastHour>;
};
type ForecastHour = {
  time: string;
  temperature?: number | undefined;
  humidity?: number | undefined;
  precipitation?: number | undefined;
  wind_speed?: number | undefined;
  cloud_cover?: number | undefined;
};
type AlertRule = {
  id: string;
  orchard_id: string;
  name: string;
  kind: AlertRuleKind;
  metric_type?: MetricType | undefined;
  comparison?: AlertComparison | undefined;
  threshold?: number | undefined;
  offline_minutes?: number | undefined;
  channels: Array<NotificationChannel>;
  enabled: boolean;
};
type AlertRuleKind = "threshold" | "offline";
type MetricType =
  | "temperature"
  | "soil_moisture"
  | "humidity"
  | "ph"
  | "battery_level";
type AlertComparison = "below" | "above";
type NotificationChannel = "email";
type AlertRuleInput = {
  name: string;
  kind: AlertRuleKind;
  metric_type?: MetricType | undefined;
  comparison?: AlertComparison | undefined;
  threshold?: number | undefined;
  offline_minutes?: number | undefined;
  channels: Array<NotificationChannel>;
  enabled: boolean;
};
type AlertEvent = {
  id: string;
  rule_id: string;
  rule_name: string;
  station_id: string;
  station_name: string;
  kind: AlertRuleKind;
  metric_type?: MetricType | undefined;
  comparison?: AlertComparison | undefined;
  threshold?: number | undefined;
  trigger_value?: number | undefined;
  fired_at: string;
  resolved_at?: string | undefined;
};
type TestNotification = {
  channel: NotificationChannel;
};
type LocaleSetting = {
  locale: Locale;
};
type Locale = "en" | "de" | "it";
type InviteCreate = {
  email: string;
  role: InvitableRole;
  orchard_ids: Array<string>;
};
type InvitableRole = "viewer" | "manager";
type OrchardMember = {
  user_id: string;
  name?: string | undefined;
  email?: string | undefined;
  role: OrchardRole;
};
type OrchardMemberUpdate = {
  role: InvitableRole;
};
type OrchardInvite = {
  id: string;
  email: string;
  role: InvitableRole;
  created_at: string;
};
type OrchardPeople = {
  members: Array<OrchardMember>;
  invites: Array<OrchardInvite>;
};
type MyInvite = {
  orchard_id: string;
  orchard_name: string;
  role: InvitableRole;
  invited_by?: string | undefined;
};
type Error = Partial<{
  code: number;
  key: ErrorKey;
  message: string;
}>;
type ErrorKey =
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "invalid_request"
  | "invalid_email"
  | "alert_kind_immutable"
  | "channel_unavailable"
  | "test_notification_failed"
  | "user_lookup_failed"
  | "owner_role_fixed"
  | "owner_cannot_be_removed"
  | "owner_cannot_leave"
  | "parcel_number_invalid"
  | "parcel_not_found"
  | "parcel_without_plot"
  | "geodata_unavailable";

const Parcel: z.ZodType<Parcel> = z
  .object({
    municipality: z.number().int().gte(1),
    number: z
      .string()
      .max(16)
      .regex(/^\.?\d+(\/\d+)?$/),
  })
  .strict()
  .passthrough();
const OrchardCreate: z.ZodType<OrchardCreate> = z
  .object({ name: z.string().min(2).max(32), parcel: Parcel.optional() })
  .strict()
  .passthrough();
const OrchardRole = z.enum(["viewer", "manager", "owner"]);
const StationLocation: z.ZodType<StationLocation> = z
  .object({
    latitude: z.number().gte(-90).lte(90),
    longitude: z.number().gte(-180).lte(180),
    accuracy_m: z.number().gte(0).optional(),
  })
  .strict()
  .passthrough();
const Station: z.ZodType<Station> = z
  .object({
    id: z.string().uuid(),
    orchard_id: z.string().uuid(),
    name: z.string(),
    device_id: z.string(),
    location: StationLocation.optional(),
  })
  .strict()
  .passthrough();
const Plot: z.ZodType<Plot> = z
  .object({
    outline: z.array(z.array(z.number()).min(2).max(2)),
    area: z.number().optional(),
  })
  .strict()
  .passthrough();
const Orchard: z.ZodType<Orchard> = z
  .object({
    id: z.string().uuid(),
    role: OrchardRole,
    name: z.string().min(2).max(32),
    stations: z.array(Station).optional(),
    parcel: Parcel.optional(),
    plot: Plot.optional(),
  })
  .strict()
  .passthrough();
const ErrorKey = z.enum([
  "unauthorized",
  "forbidden",
  "not_found",
  "invalid_request",
  "invalid_email",
  "alert_kind_immutable",
  "channel_unavailable",
  "test_notification_failed",
  "user_lookup_failed",
  "owner_role_fixed",
  "owner_cannot_be_removed",
  "owner_cannot_leave",
  "parcel_number_invalid",
  "parcel_not_found",
  "parcel_without_plot",
  "geodata_unavailable",
]);
const Error: z.ZodType<Error> = z
  .object({ code: z.number().int(), key: ErrorKey, message: z.string() })
  .partial()
  .strict()
  .passthrough();
const OrchardUpdate: z.ZodType<OrchardUpdate> = z
  .object({ name: z.string().min(2).max(32), parcel: Parcel })
  .partial()
  .strict()
  .passthrough();
const ForecastHour: z.ZodType<ForecastHour> = z
  .object({
    time: z.string(),
    temperature: z.number().optional(),
    humidity: z.number().optional(),
    precipitation: z.number().optional(),
    wind_speed: z.number().optional(),
    cloud_cover: z.number().optional(),
  })
  .strict()
  .passthrough();
const Forecast: z.ZodType<Forecast> = z
  .object({
    source: z.string().optional(),
    issued_at: z.string().optional(),
    hours: z.array(ForecastHour),
  })
  .strict()
  .passthrough();
const StationCreate = z
  .object({ orchard_id: z.string().uuid(), name: z.string() })
  .strict()
  .passthrough();
const StationCredentials = z
  .object({
    id: z.string().uuid(),
    orchard_id: z.string().uuid(),
    name: z.string(),
    device_id: z.string(),
    app_eui: z.string(),
    app_key: z.string(),
  })
  .strict()
  .passthrough();
const StationUpdate = z
  .object({ name: z.string(), device_id: z.string() })
  .partial()
  .strict()
  .passthrough();
const AlertRuleKind = z.enum(["threshold", "offline"]);
const MetricType = z.enum([
  "temperature",
  "soil_moisture",
  "humidity",
  "ph",
  "battery_level",
]);
const AlertComparison = z.enum(["below", "above"]);
const NotificationChannel = z.literal("email");
const AlertRule: z.ZodType<AlertRule> = z
  .object({
    id: z.string().uuid(),
    orchard_id: z.string().uuid(),
    name: z.string(),
    kind: AlertRuleKind,
    metric_type: MetricType.optional(),
    comparison: AlertComparison.optional(),
    threshold: z.number().optional(),
    offline_minutes: z.number().int().optional(),
    channels: z.array(NotificationChannel),
    enabled: z.boolean(),
  })
  .strict()
  .passthrough();
const AlertRuleInput: z.ZodType<AlertRuleInput> = z
  .object({
    name: z.string(),
    kind: AlertRuleKind,
    metric_type: MetricType.optional(),
    comparison: AlertComparison.optional(),
    threshold: z.number().optional(),
    offline_minutes: z.number().int().optional(),
    channels: z.array(NotificationChannel),
    enabled: z.boolean(),
  })
  .strict()
  .passthrough();
const AlertEvent: z.ZodType<AlertEvent> = z
  .object({
    id: z.string().uuid(),
    rule_id: z.string().uuid(),
    rule_name: z.string(),
    station_id: z.string().uuid(),
    station_name: z.string(),
    kind: AlertRuleKind,
    metric_type: MetricType.optional(),
    comparison: AlertComparison.optional(),
    threshold: z.number().optional(),
    trigger_value: z.number().optional(),
    fired_at: z.string().datetime({ offset: true }),
    resolved_at: z.string().datetime({ offset: true }).optional(),
  })
  .strict()
  .passthrough();
const TestNotification: z.ZodType<TestNotification> = z
  .object({ channel: NotificationChannel })
  .strict()
  .passthrough();
const Locale = z.enum(["en", "de", "it"]);
const LocaleSetting: z.ZodType<LocaleSetting> = z
  .object({ locale: Locale })
  .strict()
  .passthrough();
const InvitableRole = z.enum(["viewer", "manager"]);
const InviteCreate: z.ZodType<InviteCreate> = z
  .object({
    email: z.string(),
    role: InvitableRole,
    orchard_ids: z.array(z.string().uuid()).min(1).max(100),
  })
  .strict()
  .passthrough();
const InviteResult = z
  .object({
    invited_orchard_ids: z.array(z.string().uuid()),
    skipped_orchard_ids: z.array(z.string().uuid()),
    email_sent: z.boolean(),
  })
  .strict()
  .passthrough();
const OrchardMember: z.ZodType<OrchardMember> = z
  .object({
    user_id: z.string(),
    name: z.string().optional(),
    email: z.string().optional(),
    role: OrchardRole,
  })
  .strict()
  .passthrough();
const OrchardInvite: z.ZodType<OrchardInvite> = z
  .object({
    id: z.string().uuid(),
    email: z.string(),
    role: InvitableRole,
    created_at: z.string().datetime({ offset: true }),
  })
  .strict()
  .passthrough();
const OrchardPeople: z.ZodType<OrchardPeople> = z
  .object({ members: z.array(OrchardMember), invites: z.array(OrchardInvite) })
  .strict()
  .passthrough();
const OrchardMemberUpdate: z.ZodType<OrchardMemberUpdate> = z
  .object({ role: InvitableRole })
  .strict()
  .passthrough();
const MyInvite: z.ZodType<MyInvite> = z
  .object({
    orchard_id: z.string().uuid(),
    orchard_name: z.string(),
    role: InvitableRole,
    invited_by: z.string().optional(),
  })
  .strict()
  .passthrough();
const InviteAnswer = z
  .object({ orchard_ids: z.array(z.string().uuid()).min(1).max(100) })
  .strict()
  .passthrough();
const Metric = z
  .object({
    station_id: z.string().uuid(),
    metric_type: z.enum([
      "temperature",
      "soil_moisture",
      "humidity",
      "ph",
      "battery_level",
    ]),
    timestamp: z.string(),
    value: z.number(),
  })
  .strict()
  .passthrough();

export const schemas = {
  Parcel,
  OrchardCreate,
  OrchardRole,
  StationLocation,
  Station,
  Plot,
  Orchard,
  ErrorKey,
  Error,
  OrchardUpdate,
  ForecastHour,
  Forecast,
  StationCreate,
  StationCredentials,
  StationUpdate,
  AlertRuleKind,
  MetricType,
  AlertComparison,
  NotificationChannel,
  AlertRule,
  AlertRuleInput,
  AlertEvent,
  TestNotification,
  Locale,
  LocaleSetting,
  InvitableRole,
  InviteCreate,
  InviteResult,
  OrchardMember,
  OrchardInvite,
  OrchardPeople,
  OrchardMemberUpdate,
  MyInvite,
  InviteAnswer,
  Metric,
};

const endpoints = makeApi([
  {
    method: "put",
    path: "/alert-rules/:ruleId",
    alias: "updateAlertRule",
    requestFormat: "json",
    parameters: [
      {
        name: "body",
        type: "Body",
        schema: AlertRuleInput,
      },
      {
        name: "ruleId",
        type: "Path",
        schema: z.string().uuid(),
      },
    ],
    response: AlertRule,
    errors: [
      {
        status: 400,
        description: `Invalid input`,
        schema: Error,
      },
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
      {
        status: 404,
        description: `Alert rule not found`,
        schema: Error,
      },
    ],
  },
  {
    method: "delete",
    path: "/alert-rules/:ruleId",
    alias: "deleteAlertRule",
    requestFormat: "json",
    parameters: [
      {
        name: "ruleId",
        type: "Path",
        schema: z.string().uuid(),
      },
    ],
    response: z.void(),
    errors: [
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
      {
        status: 404,
        description: `Alert rule not found`,
        schema: Error,
      },
    ],
  },
  {
    method: "post",
    path: "/invites",
    alias: "createInvites",
    requestFormat: "json",
    parameters: [
      {
        name: "body",
        type: "Body",
        schema: InviteCreate,
      },
    ],
    response: InviteResult,
    errors: [
      {
        status: 400,
        description: `Invalid input`,
        schema: Error,
      },
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
      {
        status: 404,
        description: `One of the orchards does not exist or is not owned by the caller`,
        schema: Error,
      },
      {
        status: 502,
        description: `The account directory could not be reached`,
        schema: Error,
      },
    ],
  },
  {
    method: "get",
    path: "/me/invites",
    alias: "getMyInvites",
    requestFormat: "json",
    response: z.array(MyInvite),
    errors: [
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
      {
        status: 502,
        description: `The account directory could not be reached`,
        schema: Error,
      },
    ],
  },
  {
    method: "post",
    path: "/me/invites/accept",
    alias: "acceptMyInvites",
    requestFormat: "json",
    parameters: [
      {
        name: "body",
        type: "Body",
        schema: InviteAnswer,
      },
    ],
    response: z.void(),
    errors: [
      {
        status: 400,
        description: `Invalid input`,
        schema: Error,
      },
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
      {
        status: 502,
        description: `The account directory could not be reached`,
        schema: Error,
      },
    ],
  },
  {
    method: "post",
    path: "/me/invites/decline",
    alias: "declineMyInvites",
    requestFormat: "json",
    parameters: [
      {
        name: "body",
        type: "Body",
        schema: InviteAnswer,
      },
    ],
    response: z.void(),
    errors: [
      {
        status: 400,
        description: `Invalid input`,
        schema: Error,
      },
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
      {
        status: 502,
        description: `The account directory could not be reached`,
        schema: Error,
      },
    ],
  },
  {
    method: "put",
    path: "/me/locale",
    alias: "setMyLocale",
    description: `The app reports its language on sign-in and when it is changed. Emails to the caller (alerts, invitations) are written in it.`,
    requestFormat: "json",
    parameters: [
      {
        name: "body",
        type: "Body",
        schema: LocaleSetting,
      },
    ],
    response: z.void(),
    errors: [
      {
        status: 400,
        description: `Not a language the server writes in`,
        schema: Error,
      },
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
    ],
  },
  {
    method: "post",
    path: "/me/notifications/test",
    alias: "sendTestNotification",
    requestFormat: "json",
    parameters: [
      {
        name: "body",
        type: "Body",
        schema: TestNotification,
      },
    ],
    response: z.void(),
    errors: [
      {
        status: 400,
        description: `The channel is not set up on this server`,
        schema: Error,
      },
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
      {
        status: 502,
        description: `The notification could not be delivered`,
        schema: Error,
      },
    ],
  },
  {
    method: "get",
    path: "/metrics",
    alias: "getMetrics",
    requestFormat: "json",
    parameters: [
      {
        name: "metric_type",
        type: "Query",
        schema: z.enum([
          "temperature",
          "soil_moisture",
          "humidity",
          "ph",
          "battery_level",
        ]),
      },
      {
        name: "station_id",
        type: "Query",
        schema: z.string().uuid(),
      },
      {
        name: "start_time",
        type: "Query",
        schema: z.string().optional(),
      },
      {
        name: "end_time",
        type: "Query",
        schema: z.string().optional(),
      },
    ],
    response: z.array(Metric),
    errors: [
      {
        status: 400,
        description: `Invalid parameter`,
        schema: Error,
      },
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
      {
        status: 404,
        description: `Station not found`,
        schema: Error,
      },
    ],
  },
  {
    method: "post",
    path: "/orchards",
    alias: "createOrchard",
    requestFormat: "json",
    parameters: [
      {
        name: "body",
        type: "Body",
        schema: OrchardCreate,
      },
    ],
    response: Orchard,
    errors: [
      {
        status: 400,
        description: `Invalid input, or the parcel does not exist or has no cultivated plot on it`,
        schema: Error,
      },
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
      {
        status: 503,
        description: `The provincial geodata service could not be reached to look up the parcel`,
        schema: Error,
      },
    ],
  },
  {
    method: "get",
    path: "/orchards",
    alias: "getOrchards",
    requestFormat: "json",
    response: z.array(Orchard),
    errors: [
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
    ],
  },
  {
    method: "get",
    path: "/orchards/:orchardId",
    alias: "getOrchard",
    requestFormat: "json",
    parameters: [
      {
        name: "orchardId",
        type: "Path",
        schema: z.string().uuid(),
      },
    ],
    response: Orchard,
    errors: [
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
      {
        status: 404,
        description: `Orchard not found`,
        schema: Error,
      },
    ],
  },
  {
    method: "patch",
    path: "/orchards/:orchardId",
    alias: "updateOrchard",
    requestFormat: "json",
    parameters: [
      {
        name: "body",
        type: "Body",
        schema: OrchardUpdate,
      },
      {
        name: "orchardId",
        type: "Path",
        schema: z.string().uuid(),
      },
    ],
    response: Orchard,
    errors: [
      {
        status: 400,
        description: `Invalid input, or the parcel does not exist or has no cultivated plot on it`,
        schema: Error,
      },
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
      {
        status: 403,
        description: `The role of the caller on the orchard does not permit this`,
        schema: Error,
      },
      {
        status: 404,
        description: `Orchard not found`,
        schema: Error,
      },
      {
        status: 503,
        description: `The provincial geodata service could not be reached to look up the parcel`,
        schema: Error,
      },
    ],
  },
  {
    method: "delete",
    path: "/orchards/:orchardId",
    alias: "deleteOrchard",
    requestFormat: "json",
    parameters: [
      {
        name: "orchardId",
        type: "Path",
        schema: z.string().uuid(),
      },
    ],
    response: z.void(),
    errors: [
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
      {
        status: 403,
        description: `The role of the caller on the orchard does not permit this`,
        schema: Error,
      },
      {
        status: 404,
        description: `Orchard not found`,
        schema: Error,
      },
    ],
  },
  {
    method: "get",
    path: "/orchards/:orchardId/alert-rules",
    alias: "getAlertRules",
    requestFormat: "json",
    parameters: [
      {
        name: "orchardId",
        type: "Path",
        schema: z.string().uuid(),
      },
    ],
    response: z.array(AlertRule),
    errors: [
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
      {
        status: 404,
        description: `Orchard not found`,
        schema: Error,
      },
    ],
  },
  {
    method: "post",
    path: "/orchards/:orchardId/alert-rules",
    alias: "createAlertRule",
    requestFormat: "json",
    parameters: [
      {
        name: "body",
        type: "Body",
        schema: AlertRuleInput,
      },
      {
        name: "orchardId",
        type: "Path",
        schema: z.string().uuid(),
      },
    ],
    response: AlertRule,
    errors: [
      {
        status: 400,
        description: `Invalid input`,
        schema: Error,
      },
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
      {
        status: 404,
        description: `Orchard not found`,
        schema: Error,
      },
    ],
  },
  {
    method: "get",
    path: "/orchards/:orchardId/alerts",
    alias: "getAlertEvents",
    requestFormat: "json",
    parameters: [
      {
        name: "orchardId",
        type: "Path",
        schema: z.string().uuid(),
      },
    ],
    response: z.array(AlertEvent),
    errors: [
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
      {
        status: 404,
        description: `Orchard not found`,
        schema: Error,
      },
    ],
  },
  {
    method: "get",
    path: "/orchards/:orchardId/forecast",
    alias: "getOrchardForecast",
    requestFormat: "json",
    parameters: [
      {
        name: "orchardId",
        type: "Path",
        schema: z.string().uuid(),
      },
    ],
    response: Forecast,
    errors: [
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
      {
        status: 404,
        description: `Orchard not found`,
        schema: Error,
      },
    ],
  },
  {
    method: "delete",
    path: "/orchards/:orchardId/invites/:inviteId",
    alias: "revokeOrchardInvite",
    requestFormat: "json",
    parameters: [
      {
        name: "orchardId",
        type: "Path",
        schema: z.string().uuid(),
      },
      {
        name: "inviteId",
        type: "Path",
        schema: z.string().uuid(),
      },
    ],
    response: z.void(),
    errors: [
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
      {
        status: 403,
        description: `Only the owner may revoke invites`,
        schema: Error,
      },
      {
        status: 404,
        description: `Orchard or invite not found`,
        schema: Error,
      },
    ],
  },
  {
    method: "post",
    path: "/orchards/:orchardId/leave",
    alias: "leaveOrchard",
    requestFormat: "json",
    parameters: [
      {
        name: "orchardId",
        type: "Path",
        schema: z.string().uuid(),
      },
    ],
    response: z.void(),
    errors: [
      {
        status: 400,
        description: `The owner cannot leave an orchard`,
        schema: Error,
      },
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
      {
        status: 404,
        description: `Orchard not found`,
        schema: Error,
      },
    ],
  },
  {
    method: "get",
    path: "/orchards/:orchardId/members",
    alias: "getOrchardPeople",
    requestFormat: "json",
    parameters: [
      {
        name: "orchardId",
        type: "Path",
        schema: z.string().uuid(),
      },
    ],
    response: OrchardPeople,
    errors: [
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
      {
        status: 403,
        description: `Only the owner may see who has access`,
        schema: Error,
      },
      {
        status: 404,
        description: `Orchard not found`,
        schema: Error,
      },
      {
        status: 502,
        description: `The account directory could not be reached`,
        schema: Error,
      },
    ],
  },
  {
    method: "put",
    path: "/orchards/:orchardId/members/:userId",
    alias: "updateOrchardMember",
    requestFormat: "json",
    parameters: [
      {
        name: "body",
        type: "Body",
        schema: OrchardMemberUpdate,
      },
      {
        name: "orchardId",
        type: "Path",
        schema: z.string().uuid(),
      },
      {
        name: "userId",
        type: "Path",
        schema: z.string(),
      },
    ],
    response: z.void(),
    errors: [
      {
        status: 400,
        description: `Invalid role, or the member is the owner`,
        schema: Error,
      },
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
      {
        status: 403,
        description: `Only the owner may change roles`,
        schema: Error,
      },
      {
        status: 404,
        description: `Orchard or member not found`,
        schema: Error,
      },
    ],
  },
  {
    method: "delete",
    path: "/orchards/:orchardId/members/:userId",
    alias: "removeOrchardMember",
    requestFormat: "json",
    parameters: [
      {
        name: "orchardId",
        type: "Path",
        schema: z.string().uuid(),
      },
      {
        name: "userId",
        type: "Path",
        schema: z.string(),
      },
    ],
    response: z.void(),
    errors: [
      {
        status: 400,
        description: `The owner cannot be removed`,
        schema: Error,
      },
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
      {
        status: 403,
        description: `Only the owner may remove members`,
        schema: Error,
      },
      {
        status: 404,
        description: `Orchard or member not found`,
        schema: Error,
      },
    ],
  },
  {
    method: "get",
    path: "/orchards/:orchardId/stations",
    alias: "getStationsByOrchard",
    requestFormat: "json",
    parameters: [
      {
        name: "orchardId",
        type: "Path",
        schema: z.string().uuid(),
      },
    ],
    response: z.array(Station),
    errors: [
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
      {
        status: 404,
        description: `Orchard not found`,
        schema: Error,
      },
    ],
  },
  {
    method: "post",
    path: "/stations",
    alias: "createStation",
    requestFormat: "json",
    parameters: [
      {
        name: "body",
        type: "Body",
        schema: StationCreate,
      },
    ],
    response: StationCredentials,
    errors: [
      {
        status: 400,
        description: `Invalid input`,
        schema: Error,
      },
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
      {
        status: 403,
        description: `The role of the caller on the orchard does not permit this`,
        schema: Error,
      },
      {
        status: 404,
        description: `Orchard not found`,
        schema: Error,
      },
    ],
  },
  {
    method: "get",
    path: "/stations/:stationId",
    alias: "getStation",
    requestFormat: "json",
    parameters: [
      {
        name: "stationId",
        type: "Path",
        schema: z.string().uuid(),
      },
    ],
    response: Station,
    errors: [
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
      {
        status: 404,
        description: `Station not found`,
        schema: Error,
      },
    ],
  },
  {
    method: "patch",
    path: "/stations/:stationId",
    alias: "updateStation",
    requestFormat: "json",
    parameters: [
      {
        name: "body",
        type: "Body",
        schema: StationUpdate,
      },
      {
        name: "stationId",
        type: "Path",
        schema: z.string().uuid(),
      },
    ],
    response: Station,
    errors: [
      {
        status: 400,
        description: `Invalid input`,
        schema: Error,
      },
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
      {
        status: 403,
        description: `The role of the caller on the orchard does not permit this`,
        schema: Error,
      },
      {
        status: 404,
        description: `Station not found`,
        schema: Error,
      },
    ],
  },
  {
    method: "delete",
    path: "/stations/:stationId",
    alias: "deleteStation",
    requestFormat: "json",
    parameters: [
      {
        name: "stationId",
        type: "Path",
        schema: z.string().uuid(),
      },
    ],
    response: z.void(),
    errors: [
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
      {
        status: 403,
        description: `The role of the caller on the orchard does not permit this`,
        schema: Error,
      },
      {
        status: 404,
        description: `Station not found`,
        schema: Error,
      },
    ],
  },
  {
    method: "put",
    path: "/stations/:stationId/location",
    alias: "setStationLocation",
    description: `Stations carry no GNSS hardware. The location is captured once from the installer&#x27;s phone, or by placing a pin on the map, and replaced as a whole whenever the station is moved.`,
    requestFormat: "json",
    parameters: [
      {
        name: "body",
        type: "Body",
        schema: StationLocation,
      },
      {
        name: "stationId",
        type: "Path",
        schema: z.string().uuid(),
      },
    ],
    response: Station,
    errors: [
      {
        status: 400,
        description: `Invalid input`,
        schema: Error,
      },
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
      {
        status: 403,
        description: `The role of the caller on the orchard does not permit this`,
        schema: Error,
      },
      {
        status: 404,
        description: `Station not found`,
        schema: Error,
      },
    ],
  },
  {
    method: "delete",
    path: "/stations/:stationId/location",
    alias: "clearStationLocation",
    requestFormat: "json",
    parameters: [
      {
        name: "stationId",
        type: "Path",
        schema: z.string().uuid(),
      },
    ],
    response: z.void(),
    errors: [
      {
        status: 401,
        description: `Unauthorized`,
        schema: Error,
      },
      {
        status: 403,
        description: `The role of the caller on the orchard does not permit this`,
        schema: Error,
      },
      {
        status: 404,
        description: `Station not found`,
        schema: Error,
      },
    ],
  },
]);

export const api = new Zodios(endpoints);

export function createApiClient(baseUrl: string, options?: ZodiosOptions) {
  return new Zodios(baseUrl, endpoints, options);
}
