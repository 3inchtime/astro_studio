import { build } from "vite";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
const output = process.argv[2];
if (!output)
  throw Error("Pass the output directory for the frozen benchmark bundle.");
await build({
  configFile: false,
  define: { "process.env.NODE_ENV": '"production"' },
  build: {
    outDir: resolve(output),
    emptyOutDir: false,
    lib: {
      entry: fileURLToPath(new URL("./bench.ts", import.meta.url)),
      formats: ["iife"],
      name: "harnessBenchmark",
      fileName: () => "six.js",
    },
  },
});
