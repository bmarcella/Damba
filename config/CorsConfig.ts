/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * CORS configuration block consumed by the framework when the `cors` middleware
 * is provided through `IDambaParams.cors`. Keep the shape compatible with the
 * `cors` npm package's options object — `corsOptions` is forwarded as-is.
 */
export interface CorsConfig {
  allowedOrigins: ReadonlyArray<any> | any[];
  corsOptions: {
    checkOrigin: (origin: any, callback: any) => void;
    credentials: boolean;
  };
}
