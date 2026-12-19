import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const firmware = new URL("../vendor/sloop-fm1/", import.meta.url);
const source = new URL("build/preview/", firmware);
const target = new URL("../packages/sloop/assets/", import.meta.url);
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

// Export GPL-3.0-only factory data before replacing any installed assets.
const temp = mkdtempSync(join(tmpdir(), "sloop-presets-"));
try {
  const exporter = join(temp, "export-presets");
  execFileSync(
    process.env.CC || "clang",
    [
      "-O2",
      "-fwrapv",
      "-fno-strict-aliasing",
      "-Ibuild/gen",
      "-Ifirmware/src",
      "-Ifirmware/hal",
      "-isystem",
      "tests",
      fileURLToPath(new URL("export-presets.c", import.meta.url)),
      "-lm",
      "-o",
      exporter,
    ],
    { cwd: fileURLToPath(firmware), stdio: "inherit" },
  );
  const data = execFileSync(exporter);
  JSON.parse(data.toString("utf8"));
  assets.push({ name: "factory.json", data });
} finally {
  rmSync(temp, { recursive: true, force: true });
}

mkdirSync(target, { recursive: true });
for (const { name, data } of assets) {
  writeFileSync(new URL(name, target), data);
}
console.log("Updated packages/sloop/assets/");
