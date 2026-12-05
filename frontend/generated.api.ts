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
const Station: z.ZodType<Station> = z
  .object({
    id: z.string().uuid(),
    orchard_id: z.string().uuid(),
    name: z.string(),
    device_id: z.string(),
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
const Error = z
  .object({ code: z.number().int(), message: z.string() })
  .partial()
  .strict()
  .passthrough();
const OrchardUpdate: z.ZodType<OrchardUpdate> = z
  .object({ name: z.string().min(2).max(32), parcel: Parcel })
  .partial()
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
  Station,
  Plot,
  Orchard,
  Error,
  OrchardUpdate,
  StationCreate,
  StationCredentials,
  StationUpdate,
  Metric,
};

const endpoints = makeApi([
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
]);

export const api = new Zodios(endpoints);

export function createApiClient(baseUrl: string, options?: ZodiosOptions) {
  return new Zodios(baseUrl, endpoints, options);
}
