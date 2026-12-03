### Added

- **`transcribe_url` names your own transcription service** for a profile, https or plain http only on this computer.
  See [cloud transcription](../docs/installation.md#cloud-transcription).
- **WireCat's shared speech setting applies to Asterisk.** `wcat models speech set openai …` chooses the transcription
  service for every WireCat tool; each of the three settings a profile leaves unset comes from it. A failure says
  whether the value came from the shared setting or the profile, and its fix works at that level.

### Fixed

- **A failed call says what to do.** `meetings transcribe` now runs on cli-core's shared transcription engine, as
  Beeline and Zoom do: each failed call carries `engine` (who heard the audio) and `fix` (the exact command that fixes
  the cause, or `null`), in the same wording. A refused key, no credit left, an unknown model or a service out of reach
  stops the run there with `stopped: true`, instead of failing every call after it; `remaining` counts every call not
  tried.
- **The key command changes nothing else.** A missing or refused key names `wcat models ai keys set <address>`, which
  stores the key alone; for OpenAI's own address `OPENAI_API_KEY` still works for one run.
- **Only the owner changes `transcribe_engine`, `transcribe_model` and `transcribe_url`.** An agent that tries, over
  MCP or in a terminal, is refused.
