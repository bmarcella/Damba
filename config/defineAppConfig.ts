/* eslint-disable @typescript-eslint/no-explicit-any */

import type { IAppConfig } from "./IAppConfig";

/**
 * Identity helper that gives consumers full autocompletion and type-checking on
 * an `IAppConfig` literal without forcing them to spell out the generics on
 * every property.
 *
 * @example
 * ```ts
 * import { defineAppConfig } from "@Damba/v2/config/defineAppConfig";
 * import type { DataSource } from "typeorm";
 *
 * export const AppConfig = defineAppConfig<DataSource>({
 *   appName: "my-app",
 *   path: { basic: "/api", docs: {}, cicd: {} },
 *   // ...
 * });
 * ```
 *
 * Equivalent to `const x: IAppConfig<DS> = { ... }` but avoids the variable
 * annotation and lets TypeScript narrow optional properties literally.
 */
export function defineAppConfig<DS = any, S = any, IO = any>(
  config: IAppConfig<DS, S, IO>,
): IAppConfig<DS, S, IO> {
  return config;
}
