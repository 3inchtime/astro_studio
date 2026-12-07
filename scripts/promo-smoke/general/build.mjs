import { build } from "vite";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
const output = process.argv[2];
const reference = process.argv[3] === "--reference";
if (!output)
  throw Error("Pass the output directory for the frozen benchmark bundle.");
await build({
  configFile: false,
  worker: { format: "es" },
  plugins: reference
    ? [
        {
          name: "record-native-model-calls",
          transform(source, id) {
            if (!id.endsWith("/@tauri-apps/api/core.js")) return;
            const original =
              "return window.__TAURI_INTERNALS__.invoke(cmd, args, options);";
            if (!source.includes(original))
              throw new Error("Tauri invoke entry changed");
            return source.replace(
              original,
              `const send = () => window.__TAURI_INTERNALS__.invoke(cmd, args, options);
        return cmd === "propose_promo" && args.kind === "model" ? window.recordModelCall(args, send) : send();`,
            );
          },
        },
      ]
    : [],
  define: { "process.env.NODE_ENV": '"production"' },
  build: {
    outDir: resolve(output),
    emptyOutDir: false,
    lib: {
      entry: fileURLToPath(
        new URL(reference ? "./reference.ts" : "./bench.ts", import.meta.url),
      ),
      formats: ["iife"],
      name: "harnessBenchmark",
      fileName: () => (reference ? "reference.js" : "six.js"),
    },
  },
});
