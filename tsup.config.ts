import { defineConfig } from "tsup";

export default defineConfig({
  entry: [
    "index.ts",
    "auth/**/*.ts",
    "config/**/*.ts",
    "dao/**/*.ts",
    "Entity/**/*.ts",
    "errors/**/*.ts",
    "Extras/**/*.ts",
    "helper/**/*.ts",
    "IO/**/*.ts",
    "mail/**/*.ts",
    "model/**/*.ts",
    "nats/**/*.ts",
    "policies/**/*.ts",
    "Registry/**/*.ts",
    "route/**/*.ts",
    "service/**/*.ts",
    "Ui/**/*.ts",
    "!**/*.test.ts",
    "!**/*.spec.ts",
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
