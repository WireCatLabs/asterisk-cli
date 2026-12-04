### Fixed

- **`meetings transcribe --offline` refuses a profile set to transcribe with a service**, before any recording is read
  or sent (`offline.refused`), and names `pbx office config set transcribe_engine local` to transcribe on this computer
  instead. Before, `--offline` still sent the audio to the service (cli-core 3.12.10).
