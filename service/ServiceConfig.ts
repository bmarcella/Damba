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

export const DefaultDCrudValues = {
  delete: {
    path: "",
    active: true,
    middlewares: [],
    before: [],
    after: [],
  },
  post: {
    path: "",
    active: true,
    middlewares: [],
    before: [],
    after: [],
  },
  get: {
    path: "",
    active: true,
    middlewares: [],
    before: [],
    after: [],
  },
  all: {
    path: "",
    active: true,
    middlewares: [],
    before: [],
    after: [],
  },
  patch: {
    path: "",
    active: true,
    middlewares: [],
    before: [],
    after: [],
  },
  put: {
    path: "",
    active: true,
    middlewares: [],
    before: [],
    after: [],
  },
};
