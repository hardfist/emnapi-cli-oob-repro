import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import process from "node:process";

const require = createRequire(import.meta.url);
const loaderPath = process.env.REPRO_LOADER
  ? path.resolve(process.env.REPRO_LOADER)
  : path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../old_source_cli.wasi.cjs",
    );
const binding = require(loaderPath);

function readArg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1 || index + 1 >= process.argv.length) {
    return fallback;
  }
  return process.argv[index + 1];
}

const moduleCount = Number(readArg("modules", "4096"));
const itemsPerModule = Number(readArg("items-per-module", "32"));
const uniqueValueCount = Number(readArg("unique-values", "4096"));
const repeat = Number(readArg("repeat", "1"));

console.log(
  JSON.stringify({
    rayonThreads: binding.rayonNumThreads(),
    moduleCount,
    itemsPerModule,
    uniqueValueCount,
    repeat,
  }),
);

const checksum = binding.indexmapBuildStress(
  moduleCount,
  itemsPerModule,
  uniqueValueCount,
  repeat,
);
console.log(JSON.stringify({ checksum }));
