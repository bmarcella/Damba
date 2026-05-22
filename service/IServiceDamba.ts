/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Request, Response, NextFunction } from "express";
import { RouteKey } from "./DambaHelper";
import { DambaApi, DExtrasHandler, Extras } from "./DambaService";
import { DEvent } from "./DEvent";
export type TimeoutType = {
  in?: number;
  out?: number;
};
export interface IDActionConfig {
  timeout?: TimeoutType;
  description?: string;
  validators?: {
    params?: unknown;
    query?: unknown;
    body?: unknown;
    response?: { statusCode: number; schema: unknown };
  };
}

export type PropType<T, K extends keyof T> = T[K];

export type ExtrasMap = Record<string, Record<string, (...args: any[]) => any>>;

/**
 * Typed extras shape: a service-keyed map of named functions. Users declare
 * the concrete shape of their extras and combine with module augmentation
 * to type `req.extras` / `e.in.extras` across the app.
 *
 * @example
 * ```ts
 * import type { DExtras } from "@Damba/v2/service/IServiceDamba";
 *
 * export type AppExtras = DExtras<{
 *   users: { findById: (id: string) => Promise<User> };
 *   posts: { recent: () => Promise<Post[]> };
 * }>;
 *
 * declare module "express-serve-static-core" {
 *   interface Request { extras: AppExtras }
 * }
 * ```
 *
 * After augmentation, `e.in.extras.users.findById(id)` is fully typed in handlers.
 */
export type DExtras<
  TShape extends Record<
    string,
    Record<string, (...args: any[]) => any>
  > = ExtrasMap,
> = TShape;

// /** Adjust this to your repository expectations. If you use TypeORM, use EntityTarget from typeorm. */
export type EntityCtor<T = any> = abstract new (...args: any[]) => T;
export type EntityTarget<T = any> = EntityCtor<T>;

export enum Http {
  GET = "GET",
  POST = "POST",
  PUT = "PUT",
  DELETE = "DELETE",
  PATCH = "PATCH",
}
/**
 * Handler for a single Socket.io event.
 *
 * Generics:
 *   - TPayload — the type of the message payload. Default `any` for back-compat;
 *                opt into stricter typing by declaring the event payload shape.
 *   - SK       — socket type (defaults to `any` — typically `Socket` from socket.io).
 *   - IO       — io server type (defaults to `any` — typically `Server` from socket.io).
 */
export type EventHandler<TPayload = any, SK = any, IO = any> = (
  sokect: SK,
  payload?: TPayload,
  _callback?: any,
  io?: IO,
) => void | any | Promise<void> | Promise<any>;

export type ServiceFn<
  REQ = Request,
  RES = Response,
  NEXT = NextFunction,
> = (damba_event: DEvent<REQ, RES, NEXT>) => any | Promise<any>;

export interface IServiceDefinition<
  REQ = Request,
  RES = Response,
  NEXT = NextFunction,
> {
  middleware?: ((req: REQ, res: RES, next: NEXT) => any)[] | [];
  method?: Http;
  behavior: ServiceFn<REQ, RES, NEXT>[] | ServiceFn<REQ, RES, NEXT>;
  extras?: Record<string, (...args: any[]) => any>;
  config?: IDActionConfig;
}

export type IServicesMap<
  REQ = Request,
  RES = Response,
  NEXT = NextFunction,
> = {
  [K in RouteKey]?: IServiceDefinition<REQ, RES, NEXT>;
};

export type IServiceProvider<
  REQ = Request,
  RES = Response,
  NEXT = NextFunction,
> = {
  [path: string]: IServiceComplete<REQ, RES, NEXT>;
};

export type IModule<
  REQ = Request,
  RES = Response,
  NEXT = NextFunction,
> = {
  name: string;
  services: IServiceProvider<REQ, RES, NEXT>;
  middleware?: ((req: REQ, res: RES, next: NEXT) => any)[] | [];
};

export type SocketEventHandler<TPayload = any, S = any, IO = any> = {
  handler: EventHandler<TPayload, S, IO> | EventHandler<TPayload, S, IO>[];
  middleware?: any[];
};

/**
 * Map of socket event name → handler.
 *
 * Default usage (back-compat, untyped payloads):
 *   const events: SocketEventHandlerChain = { 'chat:send': { handler: (s, p) => ... } };
 *
 * Strictly-typed usage — declare your event payload shapes:
 *   type ChatEvents = { 'chat:send': { roomId: string; text: string } };
 *   const events: SocketEventHandlerChain<ChatEvents> = {
 *     'chat:send': { handler: (s, p) => { /* p.roomId is string * / } },
 *   };
 */
export type SocketEventHandlerChain<
  TEvents extends Record<string, any> = Record<string, any>,
  S = any,
  IO = any,
> = {
  [K in keyof TEvents]: SocketEventHandler<TEvents[K], S, IO>;
};

export interface IServiceComplete<
  REQ = Request,
  RES = Response,
  NEXT = NextFunction,
> {
  service: IServicesMap<REQ, RES, NEXT>;
  middleware?: ((req: REQ, res: RES, next: NEXT) => any)[] | [];
  dbEntity?: new (...args: any[]) => any | any;
  events?: SocketEventHandlerChain<any, any>;
  rootExtras?: DExtrasHandler;
}

export type AnyFn = (...args: any[]) => any;
/**
 * @param socket - The socket instance.
 * @param payload - The payload of the event.
 * @param callback - The callback function.
 * @param io - The IO instance.
 * @returns The socket instance or undefined if the socket should be disconnected.
 */
export type SocketMiddleware<S = any, IO = any> = (
  socket: S,
  payload?: any,
  callback?: any,
  io?: IO,
) => Promise<S | undefined> | S | undefined;
