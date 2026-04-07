import { spawn } from "node:child_process";
import process from "node:process";

function run(command, args, options = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd: options.cwd ?? process.cwd(),
      env: { ...process.env, ...(options.env ?? {}) },
      shell: false,
      stdio: "inherit",
    });

    child.on("exit", (code, signal) => {
      resolve({ code, signal });
    });
  });
}

async function main() {
  let result = await run("rustup", ["target", "add", "wasm32-wasip1-threads"]);
  if (result.code !== 0) {
    process.exit(result.code ?? 1);
  }

  result = await run("npm", [
    "exec",
    "--",
    "napi",
    "build",
    "--platform",
    "--release",
    "--target",
    "wasm32-wasip1-threads",
    "--js",
    "binding-cli.cjs",
    "--dts",
    "binding-cli.d.ts",
    "--no-dts-header",
  ]);
  if (result.code !== 0) {
    process.exit(result.code ?? 1);
  }
}

await main();
