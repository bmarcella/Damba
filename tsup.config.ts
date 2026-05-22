import { defineConfig } from "tsup";

export default defineConfig({
  entry: [
    "index.ts",
    "auth/**/*.ts",
    "config/**/*.ts",
    "dao/**/*.ts",
    "entity/**/*.ts",
    "errors/**/*.ts",
    "extras/**/*.ts",
    "helper/**/*.ts",
    "io/**/*.ts",
    "mail/**/*.ts",
    "model/**/*.ts",
    "nats/**/*.ts",
    "policies/**/*.ts",
    "registry/**/*.ts",
    "route/**/*.ts",
    "service/**/*.ts",
    "ui/**/*.ts",
    "!**/*.test.ts",
    "!**/*.spec.ts",
    "!__tests__/**/*",
  ],
  format: ["cjs", "esm"],
  dts: true,
  sourcemap: true,
  clean: true,
  splitting: false,
  treeshake: false,
  target: "es2020",
  outDir: "dist",
  outExtension({ format }) {
    return { js: format === "cjs" ? ".cjs" : ".mjs" };
  },
});
