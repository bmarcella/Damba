/* eslint-disable @typescript-eslint/no-explicit-any */

import type { Request, Response, NextFunction } from "express";
import { ErrorMessage } from "../helper/ErrorMessage";
import { DEvent } from "./DEvent";
import { ServiceConfig } from "./ServiceConfig";

/**
 * Fields the framework expects on the request at runtime.
 * Consumers attach these via `AppConfig.call.helper` and an `Express.Request`
 * augmentation. The framework references them through this internal alias.
 */
type FrameworkReq = Request & {
  DRepository: { DGet: (...args: any[]) => Promise<any> };
  data?: Record<string, any>;
};

interface PropsDefaultDMiddlewares {
  DCheckIfExist: (e: DEvent) => Promise<void> | void;
}

export const defaultDMiddlewares = <
  REQ = Request,
  RES = Response,
  NEXT = NextFunction,
>(
  service_name: string,
  config: ServiceConfig<REQ, RES, NEXT>,
  entity?: new (...args: any[]) => any
): PropsDefaultDMiddlewares => {
  return {
    DCheckIfExist: async (e: DEvent) => {
      const req = e.in as FrameworkReq;
      const name_id = config?.id_name || "id";
      let id = req.params[name_id];
      if (!id) id = req.body?.[name_id];

      if (!id) throw new Error(`${name_id} not found in params or body`);
      if (!entity) throw new Error("Entity class not provided to createBehaviors");

      const object = (await req.DRepository.DGet(entity, {
        where: { [name_id]: id },
      })) as any;

      if (!object) {
        // Express: sendStatus ends the response; you can't chain .send() after it.
        e.out.status(404).send({ error: ErrorMessage.NOT_FOUND });
        return;
      }
      // set Data
      req.data = {
        ...(req.data ?? {}),
        [service_name]: object,
      };
      e.go();
    },
  };
};
