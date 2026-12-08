# Testing

How the tests run, and what they never touch. The rules are the handbook's
[Testing page](../../node_modules/@wirecat/cli-base/docs/standards/testing.md).

- `pnpm test` runs vitest. `@wirecat/cli-base/testing/setup` gives each test file its own temporary home folder, a
  keyring that throws and no network, and points this CLI's config, state, cache and the shared store into that
  folder. `src/testing/sandbox.ts` names the config folder, which tests write into by name.
- `pnpm test:coverage` adds the coverage floor in `vitest.config.ts`.
- `pnpm test:slow` lists the 20 slowest tests and the 10 slowest files. No test waits for real time (`WC-TEST-5`):
  waits go through an injected sleep, and `fakeClock()` from `@wirecat/cli-base/testing` records them.
- Each run logs the command lines the tests drove (`coverage/argv.jsonl`). `pnpm test:matrix` turns that log into
  [test-matrix.md](test-matrix.md); a command or option no test drives needs a reason in
  `scripts/test-matrix-untested.ts`.
- `pnpm contracts:check` runs the built CLI against `contracts/plan.json`: help, discovery, errors and the MCP tool
  list. `pnpm exec cli-contract contracts/plan.json --update` rewrites the snapshots; review the diff.
- `pnpm contracts:upgrade` does not exist yet, and `.github/workflows/ci.yml` skips the step. It needs both local
  state of the CLI's own (a store, a sync cursor, any other file its code writes and reads back) and a published
  version to upgrade from; the skeleton has neither, and the config file and run records are cli-core's
  ([WC-TEST-14](../../node_modules/@wirecat/cli-base/docs/standards/testing.md)). Once the CLI keeps such state and its
  first version is on npm, add the script, as
  [drive-cli does](https://github.com/WireCatLabs/drive-cli/blob/150b105569a98fbd0d4b66349305ad84128adfda/package.json#L37), and remove the skip.
- `pnpm smoke` installs the packed package into a temporary folder and runs it offline.
- `pnpm audit:commands` audits the command tree beside the latest published WireCat CLIs.

## The bundle a user installs

`pnpm build` compiles `src/` with `tsc`, then cli-base's `cli-dev bundle`
([WC-LAY-10](https://github.com/WireCatLabs/cli-base/blob/main/docs/standards/layout.md))
bundles `dist/bin/pbx.js` into `dist/bundle/` and makes the bin a loader. The vitest suite runs
against `src/`, so `scripts/smoke-bundle.ts` is the proof the bundle works: `pnpm smoke:node` runs it
under Node and `pnpm smoke:bun` under Bun, both in CI.

## A local Asterisk

`bin/dev-pbx up` runs a small office's Asterisk 22 in Docker and makes twelve test calls. Two people in sales answer
ring group 600, one in support answers queue 700, and the calls cover an answered call, a missed one that ends in
voicemail and is called back, a queue wait, a busy line, a blind transfer, an internal call, answered and unanswered
outgoing calls, a caller who hangs up while it rings, an anonymous caller and a repeat caller. No phone or SIP account
is needed: each call is a pair of Asterisk's own channels, and every side plays a phrase in Russian made with
`espeak-ng`. The dial plan is in `dev/pbx/extensions.conf`; nothing in `dev/` ships in the npm package.

The CDR goes to `Master.csv` and to Postgres, in FreePBX's `cdr` table with `recordingfile`, where the user
`pbx_reader` (password `pbx-dev-read`, a test one for this container only) can only read. Recordings land under
FreePBX's dated folders in `~/.cache/asterisk-dev-pbx` (`WCPBX_DEV_DATA` moves it). The PBX runs in the computer's time
zone, as `pbx` assumes when `cdr_timezone` is not set. The script prints the `pbx` settings for both sources, for the
CLI or for WireCat Desktop. `bin/dev-pbx calls` makes the calls again, `bin/dev-pbx down` removes the containers, and
`WCPBX_DEV_NAME` with `WCPBX_DEV_DB_PORT` runs a second stand beside the first.

- A recording younger than two minutes is left for the next sync, which still reads it: sync reads the last six hours
  again.
- The local speech model understands the synthetic voice only in part.
