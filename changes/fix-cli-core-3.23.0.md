### Fixed

- **`session end` fails when the keyring is locked and may still hold the sign-in** (`credentials.unreachable`). It printed `ended: []` and exited 0, and the sign-in was there again after the unlock.
- **`meetings sync --since-time` later than the last sync loses nothing.** The calls between the two were never fetched. To fetch what an earlier run left out, run `meetings sync --since-time <a time before the gap>` once.
- **A sync that stops at its time limit goes on from the first call it did not reach**, so a busy stretch no longer stops it at the same calls each time.
- cli-core 3.23.0 (from 3.22.0) and cli-base 3.9.0.
