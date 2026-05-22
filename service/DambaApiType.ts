import type { Request, Response, NextFunction } from "express";
import { DambaRepository } from "../dao";
import { DEvent } from "./DEvent";
import { DambaApi, Extras } from "./DambaService";
import {
  EventHandler,
  ExtrasMap,
  ServiceFn,
  IDActionConfig,
  IServiceProvider,
  AnyFn,
} from "./IServiceDamba";
import { QCtor } from "./QueuesBull";
import type { DambaEnv } from "../config/env";

export type DambaApiType<
  T = any,
  REQ = Request,
  RES = Response,
  NEXT = NextFunction,
  ENTITY extends new (...args: any[]) => any = new (...args: any[]) => any,
> = {
  simple_service_name: string;
  Entity: ENTITY | undefined; // runtime "typeof entity" is not representable; see below note
  __redis: any;
  DRepository: () => DambaRepository;
  QueryBuilder: (name?: boolean) => any;
  on: <SK, IO = any>(
    name: string,
    on: EventHandler<SK, IO> | EventHandler<SK, IO>[],
    middleware?: any[],
  ) => void;
  DFindOne: (where: any) => Promise<any>;
  DFindAll: (where: any) => Promise<any>;
  DFindOneById: () => Promise<any>;
  setQueue: <NQ>(ctor: QCtor<NQ>) => void;
  queue: <NQ>(fullQueueName: string) => NQ;
  enqueue: <E>(
    fullQueueName: string,
    data: E,
    opts?: any,
    jobName?: string,
  ) => Promise<{ id: string; full: any }>;

  middlewares: any;
  data: () => any;
  setData: (new_data: any) => void;

  body: () => any;
  params: () => any;
  query: () => any;

  DSave: (obj: any) => Promise<any>;

  DGet: (
    _path: string,
    _behavior: ServiceFn<REQ, RES, NEXT>[] | ServiceFn<REQ, RES, NEXT>,
    _extras?: Record<string, AnyFn>,
    _middleware?: ((de: DEvent<REQ, RES, NEXT>) => any)[],
    _config?: IDActionConfig,
  ) => void;

  DPost: (
    _path: string,
    _behavior: ServiceFn<REQ, RES, NEXT>[] | ServiceFn<REQ, RES, NEXT>,
    _extras?: Record<string, AnyFn>,
    _middleware?: ((de: DEvent<REQ, RES, NEXT>) => any)[],
    _config?: IDActionConfig,
  ) => void;

  DDelete: (
    _path: string,
    _behavior: ServiceFn<REQ, RES, NEXT>[] | ServiceFn<REQ, RES, NEXT>,
    _extras?: Record<string, AnyFn>,
    _middleware?: ((de: DEvent<REQ, RES, NEXT>) => any)[],
    _config?: IDActionConfig,
  ) => void;

  DPatch: (
    _path: string,
    _behavior: ServiceFn<REQ, RES, NEXT>[] | ServiceFn<REQ, RES, NEXT>,
    _extras?: Record<string, AnyFn>,
    _middleware?: ((de: DEvent<REQ, RES, NEXT>) => any)[],
    _config?: IDActionConfig,
  ) => void;

  DPut: (
    _path: string,
    _behavior: ServiceFn<REQ, RES, NEXT>[] | ServiceFn<REQ, RES, NEXT>,
    _extras?: Record<string, AnyFn>,
    _middleware?: ((de: DEvent<REQ, RES, NEXT>) => any)[],
    _config?: IDActionConfig,
  ) => void;

  /**
   * Map of all extras registered for this service's routes,
   * keyed by `simple_service_name` then by extras-function name.
   * Typed as `ExtrasMap` so `api.extras.<svc>.<fn>` is callable
   * (loose return) instead of fully `any`.
   */
  extras: ExtrasMap;

  /**
   * Typed env-var accessor — read `process.env` from inside a service
   * without sprinkling `process.env.X!` everywhere.
   *
   * @example
   * ```ts
   * const port = api.env.int("PORT", 3000);
   * const secret = api.env.must("SESSION_SECRET");
   * const debug = api.env.bool("DEBUG");
   * ```
   */
  env: DambaEnv;

  done: (
    rootExtras?: Extras<DambaApi<T, REQ, RES, NEXT>> | undefined,
  ) => IServiceProvider<REQ, RES, NEXT>;
};
