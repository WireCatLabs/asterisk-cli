### Changed — may break callers

- **`readonly` stops only a change of the phone system, which `pbx` never makes.** A sync, tags, a transcription
  and an export run under `readonly` and through `pbx_read` over MCP; `pbx_write` refuses them and names `pbx_read`.
  `store migrate` stays a write. Set `deny` to keep an agent from a command
  ([permissions](../docs/permissions.md)).
