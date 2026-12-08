### Changed — may break callers

- **Rename `PBX_*` to `WCPBX_*`.** From this release pbx reads only the `WCPBX_` names (`WCPBX_PROFILE`,
  `WCPBX_TOKEN`, `WCPBX_READ_ONLY`, `WCPBX_CONFIG_DIR`, `WCPBX_STATE_DIR`, `WCPBX_CACHE_DIR`,
  `WCPBX_NO_UPDATE_CHECK`); the old `PBX_*` names do nothing. Rename them in your shell profile, scripts, cron jobs
  and systemd units. Schedules saved before keep running. Restart a running `mcp serve` or `mcp server start`.
- Built on @wirecat/cli-core 3.19.0 and @wirecat/cli-base 3.4.0 (were 3.18.0 and 3.3.1).
