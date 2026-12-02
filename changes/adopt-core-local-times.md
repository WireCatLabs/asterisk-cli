### Fixed

- **Built on @wirecat/cli-core 3.9.0 and @wirecat/cli-base 3.2.1** (were 3.6.3 and 3.1.4).
- **Times show in your computer's time zone, with the offset** (cli-core 3.9.0). Text lines printed stored times in
  UTC with no mark. They now read `2026-01-15 00:30 +01:00`, and a `--compact` row gives the whole date with its
  year. A `--json` answer keeps every UTC field and adds `<field>_local` beside it, such as `started_at_local`, with
  the zone in `meta.timezone`.
- **The first `--help` screen is shorter and points agents to `pbx skill show` first** (cli-core 3.9.0). A search
  with more hits and no next page says `# more: change the words`.
