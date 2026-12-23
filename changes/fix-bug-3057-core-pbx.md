### Fixed

- **`meetings sync` says when it is not complete.** A call that could not be saved, or a recordings folder the user may
  not read, was only a line in `warnings` beside `complete: true`. The answer now has `failed`, the number of such
  calls, `complete: false` and `issues`. The exit code stays 0, and the next sync tries those calls again.
- **A call that cannot be transcribed no longer holds the queue.** A silent recording was first in every run and used
  up `--max-meetings`, so older calls were never reached. A call that failed now comes after the others.
- **Two `meetings transcribe` runs of one profile at once are refused** (`file.locked`). They heard the same calls
  twice, and a cloud service was paid twice.
