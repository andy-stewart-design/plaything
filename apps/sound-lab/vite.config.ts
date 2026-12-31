import { readFileSync, readdirSync } from "node:fs";
import solid from "@solidjs/vite-plugin";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  worker: { format: "es" },
  plugins: [
    solid(),
    {
      name: "instrument-notices",
      generateBundle() {
        // Reuse the packaged licenses and SLOOP credits without a vendor checkout.
        const dir = new URL(
          "../../packages/instrument/assets/",
          import.meta.url,
        );
        for (const fileName of readdirSync(dir)) {
          if (fileName.endsWith(".txt")) {
            this.emitFile({
              type: "asset",
              fileName,
              source: readFileSync(new URL(fileName, dir)),
            });
          }
        }
      },
    },
  ],
});
