import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const source = new URL("../vendor/sloop-fm1/build/preview/", import.meta.url);
const target = new URL("../apps/sloop-poc/public/sloop/", import.meta.url);
const files = ["sloop-preview.wasm", "preview-worklet.js"];

// Read both artifacts before replacing either half of the existing pair.
const assets = files.map((name) => {
  try {
    return { name, data: readFileSync(new URL(name, source)) };
  } catch (cause) {
    throw new Error(`Cannot read ${name}. Run pnpm firmware:build first.`, {
      cause,
    });
  }
});

mkdirSync(target, { recursive: true });
for (const { name, data } of assets) {
  writeFileSync(new URL(name, target), data);
}
console.log("Updated apps/sloop-poc/public/sloop/");
