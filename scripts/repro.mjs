import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const stageDir = path.resolve(
  process.env.REPRO_STAGE_DIR || path.join(os.tmpdir(), "e"),
);
const attemptCount = Number(process.env.REPRO_ATTEMPTS || "120");
const timeoutMs = Number(process.env.REPRO_TIMEOUT_MS || "12000");
const runCwd = path.resolve(process.env.REPRO_RUN_CWD || os.tmpdir());
const requireOob = process.env.REPRO_REQUIRE_OOB === "1";
const configs = [
  {
    name: "4096x32x1",
    args: [
      "--modules",
      "4096",
      "--items-per-module",
      "32",
      "--unique-values",
      "4096",
      "--repeat",
      "1",
    ],
  },
  {
    name: "4096x32x2",
    args: [
      "--modules",
      "4096",
      "--items-per-module",
      "32",
      "--unique-values",
      "4096",
      "--repeat",
      "2",
    ],
  },
];

function copyFile(name) {
  fs.copyFileSync(path.join(repoRoot, name), path.join(stageDir, name));
}

function prepareStage() {
  fs.rmSync(stageDir, { recursive: true, force: true });
  fs.mkdirSync(stageDir, { recursive: true });
  copyFile("old_source_cli.wasi.cjs");
  copyFile("old_source_cli.wasm32-wasi.debug.wasm");
  copyFile("old_source_cli.wasm32-wasi.wasm");
  copyFile("wasi-worker.mjs");
  fs.symlinkSync(path.join(repoRoot, "node_modules"), path.join(stageDir, "node_modules"));
}

function runNode(args, env, timeout) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, {
      cwd: runCwd,
      env: { ...process.env, ...env },
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
    }, timeout);

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("exit", (code, signal) => {
      clearTimeout(timer);
      resolve({
        code,
        signal,
        stderr,
        stdout,
        timedOut,
      });
    });
  });
}

function printBlock(title, text) {
  console.log(`==> ${title}`);
  const body = text.trim();
  if (body) {
    console.log(body);
  }
}

function summarize(result) {
  const combined = `${result.stdout}\n${result.stderr}`;
  if (combined.includes("memory access out of bounds")) {
    return "oob";
  }
  if (result.timedOut) {
    return "timeout";
  }
  if (result.code === 0) {
    return "ok";
  }
  return `exit-${result.code ?? "null"}`;
}

async function main() {
  prepareStage();
  const loaderPath = path.join(stageDir, "old_source_cli.wasi.cjs");
  const controlArgs = [
    path.join(repoRoot, "scripts", "run-once.mjs"),
    ...configs[0].args,
  ];

  console.log(`==> node ${process.version}`);
  console.log(`==> staged loader ${loaderPath}`);
  console.log(`==> run cwd ${runCwd}`);
  console.log("==> control case: single-threaded");

  let result = await runNode(
    controlArgs,
    {
      NODE_NO_WARNINGS: "1",
      RAYON_NUM_THREADS: "1",
      REPRO_LOADER: loaderPath,
    },
    timeoutMs,
  );

  printBlock("control stdout", result.stdout);
  if (result.stderr.trim()) {
    printBlock("control stderr", result.stderr);
  }
  if (result.code !== 0 || result.timedOut) {
    console.error("control case failed unexpectedly");
    process.exit(1);
  }

  console.log("==> multi-threaded attempts");
  const statuses = new Map();
  let firstFailure = null;
  for (let attempt = 1; attempt <= attemptCount; attempt += 1) {
    const config = configs[(attempt - 1) % configs.length];
    result = await runNode(
      [path.join(repoRoot, "scripts", "run-once.mjs"), ...config.args],
      {
        NODE_NO_WARNINGS: "1",
        RAYON_NUM_THREADS: "32",
        REPRO_LOADER: loaderPath,
      },
      timeoutMs,
    );

    const status = summarize(result);
    statuses.set(status, (statuses.get(status) || 0) + 1);
    console.log(`attempt ${attempt}/${attemptCount} [${config.name}]: ${status}`);

    if (status === "oob") {
      printBlock("attempt stdout", result.stdout);
      printBlock("attempt stderr", result.stderr);
      console.log("==> reproduced OOB");
      return;
    }

    if (status !== "ok" && !firstFailure) {
      firstFailure = {
        status,
        stdout: result.stdout,
        stderr: result.stderr,
      };
      if (!requireOob) {
        printBlock("attempt stdout", result.stdout);
        printBlock("attempt stderr", result.stderr);
        console.log(`==> reproduced threaded WASI failure (${status})`);
        return;
      }
    }
  }

  console.error("did not observe OOB within the configured attempts");
  console.error(`summary: ${JSON.stringify(Object.fromEntries(statuses))}`);
  if (firstFailure) {
    console.error(
      "a non-OOB failure was observed; rerun without REPRO_REQUIRE_OOB=1 to treat that as success",
    );
  }
  process.exit(1);
}

await main();
