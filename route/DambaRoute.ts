/* eslint-disable @typescript-eslint/no-explicit-any */
import { IAppConfig } from "../config/IAppConfig";
import {
  Http,
  IDActionConfig,
  IModule,
  IServiceComplete,
  IServiceProvider,
  SocketEventHandlerChain,
} from "../service/IServiceDamba";
import { toHttpEnum } from "../service/DambaHelper";
import {
  normalizePath,
  makeExtrasMiddleware,
  toArray,
  asyncWrap,
  addZodValidator,
} from "./IRoute";

export const DambaRoute = <REQ, RES, NEXT, ROUTER>(
  { root, express }: any,
  modules: IModule<REQ, RES, NEXT>[],
  AppConfig?: IAppConfig<any>,
): { route: ROUTER; extras: any; events: any } => {
  let extras: any = {};
  let all_events: SocketEventHandlerChain = {};

  const _SPS_ = modules.reduce(
    (acc, module) => {
      return { ...acc, ...module.services };
    },
    {} as IServiceProvider<REQ, RES, NEXT>,
  );

  for (const [serviceMount, serviceComplete] of Object.entries(_SPS_)) {
    const sub = express.Router();
    // eslint-disable-next-line no-console
    if (AppConfig?.logRoute) console.debug("Mount service:", serviceMount);

    const { service, middleware, events, rootExtras } =
      serviceComplete as IServiceComplete<REQ, RES, NEXT>;
    const name = serviceMount.replace("/", "").toLowerCase();
    // A service named "users" and one named "/users" are mounted the same way;
    // Express only matches a mount path that starts with a slash.
    const mountPath = normalizePath(serviceMount);

    if (rootExtras) {
      extras = makeExtrasMiddleware(extras, name, rootExtras);
    }

    all_events = { ...all_events, ...events };

    for (const [key, value] of Object.entries(service)) {
      if (!value) continue;

      // Key like: "GET@/users" | "POST@users" | "PATCH@/users/:id"
      const [rawMethod, rawPath] = String(key).split("@");
      const method = toHttpEnum(rawMethod);

      if (!method) {
        // eslint-disable-next-line no-console
        if (AppConfig?.logRoute)
          console.warn(
            `Unknown HTTP verb "${rawMethod}" for route key "${key}" — skipping.`,
          );
        continue;
      }
      const routePath = normalizePath(rawPath); // ensure leading slash

      extras = makeExtrasMiddleware(extras, name, value.extras);
      const config = (value as any)?.config as IDActionConfig;
      const mws = [...toArray(value.middleware)];
      // timeouts
      if (config?.timeout) {
        mws.push((req: any, res: any, next: any) => {
          if ((config.timeout as any)?.in)
            req.setTimeout((config.timeout as any).in);
          if ((config.timeout as any)?.out)
            res.setTimeout((config.timeout as any).out);
          return next();
        });
      }

      //validators (Zod-style)
      if (config?.validators) {
        addZodValidator(mws, "body", config.validators.body);
        addZodValidator(mws, "params", config.validators.params);
        addZodValidator(mws, "query", config.validators.query);
      }

      // eslint-disable-next-line no-console
      if (AppConfig?.logRoute) {
        console.debug(
          method,
          ":",
          `${AppConfig?.path.basic}${serviceMount}${routePath}`,
        );
      }

      const handlers = Array.isArray(value.behavior)
        ? value.behavior
        : [value.behavior];

      switch (method) {
        case Http.GET:
          sub.get(routePath, ...mws, ...handlers);
          break;
        case Http.POST:
          sub.post(routePath, ...mws, ...handlers);
          break;
        case Http.DELETE:
          sub.delete(routePath, ...mws, ...handlers);
          break;
        case Http.PUT:
          sub.put(routePath, ...mws, ...handlers);
          break;
        case Http.PATCH:
          sub.patch(routePath, ...mws, ...handlers);
          break;
        default:
          // eslint-disable-next-line no-console
          if (AppConfig?.logRoute)
            console.warn(
              `Unhandled HTTP method "${method}" for route key "${key}"`,
            );
      }
    }

    // mount service-level middlewares (array or single), then sub-router
    const topLevel = toArray(middleware).map(asyncWrap);
    if (topLevel.length) {
      root.use(mountPath, ...topLevel, sub);
    } else {
      root.use(mountPath, sub);
    }
  }
  return { route: root, extras, events: all_events };
};
