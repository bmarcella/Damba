/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Request, Response, NextFunction } from "express";
import { DEvent } from "./DEvent";

export type LoaderParams = {
  method: string;
  action: string;
  index?: number;
};
// CrudActions are user-provided callbacks invoked by the framework with whatever
// DEvent shape the route was registered with. Use a permissive DEvent here so
// CrudActions can be called regardless of the surrounding generic context.
export type CrudActions = <T>(
  e: DEvent<any, any, any>,
  prev?: T,
  before?: Partial<T> | T | any
) => any | T;
export type CrudWorkerHandler = CrudActions[];
interface CrudHandler<REQ = Request, RES = Response, NEXT = NextFunction> {
  path?: string;
  active: boolean;
  middlewares?: ((de: DEvent<REQ, RES, NEXT>) => any)[];
  before: CrudWorkerHandler;
  after: CrudWorkerHandler;
}

export interface ServiceConfig<REQ = Request, RES = Response, NEXT = NextFunction> {
  id_name: string;
  crud_path: string;
  crud?: {
    delete?: CrudHandler<REQ, RES, NEXT>;
    post?: CrudHandler<REQ, RES, NEXT>;
    get: CrudHandler<REQ, RES, NEXT>;
    all: CrudHandler<REQ, RES, NEXT>;
    patch?: CrudHandler<REQ, RES, NEXT>;
    put?: CrudHandler<REQ, RES, NEXT>;
  };
}

const crudActions = (active: boolean) => ({
  delete: { path: "", active, middlewares: [], before: [], after: [] },
  post: { path: "", active, middlewares: [], before: [], after: [] },
  get: { path: "", active, middlewares: [], before: [], after: [] },
  all: { path: "", active, middlewares: [], before: [], after: [] },
  patch: { path: "", active, middlewares: [], before: [], after: [] },
  put: { path: "", active, middlewares: [], before: [], after: [] },
});

/**
 * Default CRUD configuration: **every action is disabled**. Auto-generated
 * routes have no authentication of their own, so exposing an entity must be a
 * deliberate choice. Enable the actions you need, and protect them with
 * `middlewares` (for example `authorize(...)`).
 */
export const DefaultDCrudValues = crudActions(false);

/**
 * Every CRUD action enabled with empty hooks and no middleware. Spread it and
 * add `middlewares` to each action you expose.
 *
 * @example
 * crud: { ...EnabledDCrudValues, all: { ...EnabledDCrudValues.all, middlewares: [authorize(...)] } }
 */
export const EnabledDCrudValues = crudActions(true);
