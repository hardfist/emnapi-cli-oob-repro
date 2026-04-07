# emnapi napi-rs cli wasm OOB repro

Standalone repro for a threaded WASI failure through the same stack rspack uses:

- `napi-rs`
- `@napi-rs/cli`
- `wasm32-wasip1-threads`
- `@napi-rs/wasm-runtime`
- `@emnapi/core`
- `@emnapi/runtime`

The repository also checks in the exact CLI-generated WASI artifacts that were observed to hit the trap:

- `old_source_cli.wasi.cjs`
- `old_source_cli.wasm32-wasi.debug.wasm`
- `old_source_cli.wasm32-wasi.wasm`
- `wasi-worker.mjs`

## One-command repro

```bash
./repro.sh
```

The script will:

1. install npm dependencies
2. optionally rebuild the wasm with `napi build` when `REBUILD_WASM=1`
3. stage the generated loader and wasm files into a short path under `/tmp/e`
4. run a single-threaded control case
5. retry the multi-threaded case until it hits a threaded WASI failure

## Expected output

The control case succeeds. On an affected setup, the multi-threaded case will usually do one of these:

- print `memory access out of bounds`
- hang until the per-attempt timeout kills it

The OOB form looks like:

```text
worker (tid = ...) sent an error! memory access out of bounds
Error [RuntimeError]: memory access out of bounds
    at ...calloc
    at ...__rust_alloc_zeroed
    at ...rayon_core::registry::WorkerThread::from
    at ...__wasi_thread_start_C
```

## Notes

- This repo is independent from the rspack workspace.
- The Rust crate is built with `@napi-rs/cli` via `npm run build:wasm`.
- `./repro.sh` uses the checked-in CLI-generated debug wasm by default because that path hits the OOB more readily than release-only loading.
- The staging step is intentional. The OOB is sensitive to loader and wasm path layout, so the script normalizes execution to `/tmp/e` before running.
- Tested on Node `v24.14.1`. Other Node patch versions may change the failure mode between `OOB`, timeout, and success.
- By default, `./repro.sh` treats either `OOB` or timeout as a successful reproduction of the threaded WASI failure. If you want the script to succeed only on `OOB`, run `REPRO_REQUIRE_OOB=1 ./repro.sh`.
