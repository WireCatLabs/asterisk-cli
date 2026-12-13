### Changed — may break callers

- **A locked or unreachable keyring is its own error, never "not signed in"** (cli-core 3.22.0, cli-base 3.8.0). The
  command fails with `provider_unavailable` and reason `credentials.unreachable` (exit 12) and asks to unlock the
  keyring. It was `configuration_error` with `keyring.unreachable` (exit 3). Watch for: a script that matched the old
  reason or exit 3 must match the new ones.

### Fixed

- **`session start --credential-storage` help says what each value does.** `keyring` is the keyring only, and a
  locked keyring is an error; `file` is the file only; left out, the keyring with a private file behind it. The help
  said `keyring` falls back to a file by itself, which is no longer true.
