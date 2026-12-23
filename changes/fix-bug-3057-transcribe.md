### Fixed

- **`meetings transcribe` reads every recording of a call.** A transferred call can have one recording per leg, and
  only the first was transcribed, without a word about the others. They are now one transcript, one after another. For
  a call transcribed before, run `meetings transcribe id:<call> --replace`.
- **A transcribe that runs out of time answers.** At `--timeout` the command failed and did not say which calls were
  done, though their transcripts were saved. It now stops shortly before the limit, says `complete: false` and names
  the next step.
- **`session list` shows every profile when the keyring is locked.** A profile whose password cannot be read has
  `signed_in: null` and an `error`; before, the whole list failed.
- **A recording deleted while its folder is read no longer hides the others** from that sync.
- The help and the docs no longer say that a changed recording is transcribed again by itself. `--replace` does that.
