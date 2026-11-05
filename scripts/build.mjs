import { build } from "vite";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";

process.chdir(resolve(import.meta.dirname, ".."));
// Always use the real API, even after a build of the static demonstration.
process.env.VITE_STATIC_DEMO = "false";
await build();
await writeFile(
  "dist/.adtis-build.json",
  JSON.stringify({ mode: "integrated" }),
);
