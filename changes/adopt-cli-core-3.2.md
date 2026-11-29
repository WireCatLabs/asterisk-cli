### Changed — may break callers

- **cli-core 3.2.0.** `pbx_tools_search` gives at most 5 matches, with full arguments for the first 2 and no `output`
  schema (`schema: true` with an exact name gives it). A match shows `availability` only when the command is refused
  or asks first. A listing with no words puts the upkeep commands (config, sign-in, the store, doctor and the like)
  into one `service` group.
