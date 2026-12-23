# Changelog

Notable changes to `@wirecat/asterisk-cli`. One section per version, newest first.

## 0.21.1 — 23.12.2026

### Fixed

- **`meetings sync` says when it is not complete.** A call that could not be saved, or a recordings folder the user may
  not read, was only a line in `warnings` beside `complete: true`. The answer now has `failed`, the number of such
  calls, `complete: false` and `issues`. The exit code stays 0, and the next sync tries those calls again.
- **A call that cannot be transcribed no longer holds the queue.** A silent recording was first in every run and used
  up `--max-meetings`, so older calls were never reached. A call that failed now comes after the others.
- **Two `meetings transcribe` runs of one profile at once are refused** (`file.locked`). They heard the same calls
  twice, and a cloud service was paid twice.
- **`meetings sync` keeps the calls of a `Master.csv` without `uniqueid`.** With Asterisk's default columns
  (`loguniqueid` off) the sync saved every call and then marked it deleted, so `meetings list` was empty while the
  answer named the calls as synced. To bring them back, run once `meetings sync --since-time <the first day you
  need>`.
- **A sync no longer cuts a transferred call.** When the sync's window began between two legs of a call, the stored
  call was replaced by its last legs: a later start, a shorter talk and only the last employee. The sync now also
  reads the records of the six hours before its window, for the calls that go on into it. A call cut earlier is
  repaired by `meetings sync --since-time <a time before that call>`.
- **A call over the end of summer time is saved.** Its end reads as earlier than its start, and the sync refused it
  with "Meeting ends before it starts". Its length now comes from the CDR's `duration`.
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
- **`session end` fails when the keyring is locked and may still hold the sign-in** (`credentials.unreachable`). It printed `ended: []` and exited 0, and the sign-in was there again after the unlock.
- **`meetings sync --since-time` later than the last sync loses nothing.** The calls between the two were never fetched. To fetch what an earlier run left out, run `meetings sync --since-time <a time before the gap>` once.
- **A sync that stops at its time limit goes on from the first call it did not reach**, so a busy stretch no longer stops it at the same calls each time.
- cli-core 3.23.0 (from 3.22.0) and cli-base 3.9.0.

### Security

- **mysql2 3.27.0, for a SQL injection on some database servers**
  ([GHSA-f763-mv98-7rv9](https://github.com/advisories/GHSA-f763-mv98-7rv9)). On a MySQL or MariaDB server in the
  `NO_BACKSLASH_ESCAPES` mode, a value in a query could end its quotes and run as SQL. pbx reads the CDR database
  through that call, in a read-only transaction.

## 0.21.0 — 14.12.2026

### Changed — may break callers

- **A locked or unreachable keyring is its own error, never "not signed in"** (cli-core 3.22.0, cli-base 3.8.0). The
  command fails with `provider_unavailable` and reason `credentials.unreachable` (exit 12) and asks to unlock the
  keyring. It was `configuration_error` with `keyring.unreachable` (exit 3). Watch for: a script that matched the old
  reason or exit 3 must match the new ones.

### Fixed

- **`session start --credential-storage` help says what each value does.** `keyring` is the keyring only, and a
  locked keyring is an error; `file` is the file only; left out, the keyring with a private file behind it. The help
  said `keyring` falls back to a file by itself, which is no longer true.

## 0.20.0 — 09.12.2026

### Changed — may break callers

- **`mcp add` installs a profile whose tools may write without `--allow-writes`.** It says on stderr how many tools
  may write and how to turn writes off (`pbx config set writes off`). `--allow-writes` is still accepted and does
  nothing. A script that counted on the refusal checks `potential_writes` in the answer instead.

### Fixed

- **`meetings transcribe` counts as sending audio elsewhere only when a cloud engine is chosen.** With the local
  model it is a plain fetch: over MCP it waits behind syncs, and `mcp serve` relays it to a running server. With
  `transcribe_engine openai` (the profile's, or `wcat models speech` for every tool) it runs beside other calls to a
  model service, and is never relayed.
- **A `readonly` profile refuses `account remove --delete-data`**, which deletes the account's calls from this
  computer. `--keep-data` runs as before.
- Built on @wirecat/cli-core 3.20.0 (was 3.19.0).

## 0.19.0 — 08.12.2026

### Changed — may break callers

- **Rename `PBX_*` to `WCPBX_*`.** From this release pbx reads only the `WCPBX_` names (`WCPBX_PROFILE`,
  `WCPBX_TOKEN`, `WCPBX_READ_ONLY`, `WCPBX_CONFIG_DIR`, `WCPBX_STATE_DIR`, `WCPBX_CACHE_DIR`,
  `WCPBX_NO_UPDATE_CHECK`); the old `PBX_*` names do nothing. Rename them in your shell profile, scripts, cron jobs
  and systemd units. Schedules saved before keep running. Restart a running `mcp serve` or `mcp server start`.
- Built on @wirecat/cli-core 3.19.0 and @wirecat/cli-base 3.4.0 (were 3.18.0 and 3.3.1).

## 0.18.0 — 08.12.2026

### Changed — may break callers

- **`readonly` stops only a change of the phone system, which `pbx` never makes.** A sync, tags, a transcription
  and an export run under `readonly` and through `pbx_read` over MCP; `pbx_write` refuses them and names `pbx_read`.
  `store migrate` stays a write. Set `deny` to keep an agent from a command
  ([permissions](docs/permissions.md)).

## 0.17.2 — 08.12.2026

### Fixed

- **Search by meaning embeds on the GPU, 3-5x faster where a GPU answers.** `embeddinggemma-gpu` is the default text
  model now. The first use downloads it (334 MB) and llama.cpp (46-89 MB). The store moves to it one part per sync,
  and search reads the earlier vectors until the move is done. A model chosen with `models set` never moves.
- **Write switches.** `pbx config set writes off` stops pbx's writes, `pbx config set writes.all off` stops every
  WireCat tool's. A refused write names the line the owner runs to allow it.
- **The MCP server runs calls side by side**: a search no longer waits behind a sync.
- **`mcp add hermes`** adds pbx's MCP server to Hermes Agent.
- **pbx and wcat no longer embed one shared store again and again.** wcat moves a shared store to the new default
  model and drops the old vectors. pbx on the older core embedded them again, in a loop with wcat. pbx also reads a
  store that newer WireCat tools have migrated.
- **`PBX_TOKEN` no longer writes as the wrong account.** With several profiles on the computer, a write refuses the
  variable and names the profiles; reads go on.
- Built on @wirecat/cli-core 3.17.5 and @wirecat/cli-base 3.3.1 (were 3.12.10 and 3.2.5).

## 0.17.1 — 04.12.2026

### Fixed

- **`meetings transcribe --offline` refuses a profile set to transcribe with a service**, before any recording is read
  or sent (`offline.refused`), and names `pbx office config set transcribe_engine local` to transcribe on this computer
  instead. Before, `--offline` still sent the audio to the service (cli-core 3.12.10).

## 0.17.0 — 03.12.2026

### Added

- **`transcribe_url` names your own transcription service** for a profile, https or plain http only on this computer.
  See [cloud transcription](docs/installation.md#cloud-transcription).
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

## 0.16.2 — 03.12.2026

### Fixed

- **Uses `@wirecat/cli-core` 3.12.0 and `@wirecat/cli-base` 3.2.5.** The store moves to version 89, which adds
  notifications, so `pbx` keeps reading a store that another WireCat tool on 3.12.0 has already moved. A sync run by
  WireCat Desktop prints its progress, which Desktop shows.

## 0.16.1 — 03.12.2026

### Fixed

- **Built on @wirecat/cli-core 3.9.0 and @wirecat/cli-base 3.2.1** (were 3.6.3 and 3.1.4).
- **Times show in your computer's time zone, with the offset** (cli-core 3.9.0). Text lines printed stored times in
  UTC with no mark. They now read `2026-01-15 00:30 +01:00`, and a `--compact` row gives the whole date with its
  year. A `--json` answer keeps every UTC field and adds `<field>_local` beside it, such as `started_at_local`, with
  the zone in `meta.timezone`.
- **The first `--help` screen is shorter and points agents to `pbx skill show` first** (cli-core 3.9.0). A search
  with more hits and no next page says `# more: change the words`.
- **The skill sends "what did the caller say" to `wcat` first.** An agent picks one skill by its description, and the
  old one claimed every question about the company's calls for `pbx`. The description now keeps `pbx` for importing,
  transcribing, counting and marking calls, and sends finding what was said to `wcat search all`. `pbx`'s own search
  and reads stay the fallback without wcat.
- **The agent skill sends searches to `wcat` first and gives the usual read in six steps.** It says
  `wcat search all` searches the calls together with mail, chats and notes, and keeps `pbx` for importing,
  transcribing, counting and marking calls. It no longer points an agent at the whole `commands --json` tree.

## 0.16.0 — 30.11.2026

### Added

- **`pbx store migrate`, `pbx store info` and `pbx store recover`.** A search that finds the local store behind this
  build says to run `pbx store migrate`, and this CLI had no such command. A damaged store now names `pbx store
  recover`.

### Fixed

- **Built on @wirecat/cli-core 3.6.3 and @wirecat/cli-base 3.1.4** (were 3.4.0 and 2.1.0).
- **A search never writes to the local store**, so a store this CLI may not write is searched too. A command that
  writes indexes what it stored when it closes the store.
- **`session end` after `session start --credential-storage file` deletes `credentials.json`** when it held the last
  sign-in. It was left behind as `{}`. A file that still holds another profile's sign-in is kept.
- **The release checks keep passing after 2026-12-11.** cli-base 2.x's audit named shared differences due on
  2026-11-27, which cli-base 3.1.4 has reviewed.
- **A read-only open no longer builds indexes**, so the first search after an upgrade reads the store as it is.

## 0.15.0 — 29.11.2026

### Fixed

- **The help of `meetings show` and `meetings transcript` no longer sends an agent to wcat** (cli-core 3.3.0, was
  3.2.0). It ended with "record it with `wcat facts add` or `wcat memories add`". pbx answers only about its own
  calls.

### Security

- **Search by meaning no longer lets ONNX Runtime report to Microsoft** (cli-core 3.4.0, was 3.3.0). Microsoft's ONNX
  Runtime runs the meaning models once `pbx models download` placed it. Its usage telemetry is on by default: on Linux
  and macOS it kept a device id and an event queue in `~/.cache/Microsoft/DeveloperTools/.onnxruntime/` (macOS:
  `~/Library/Application Support/Microsoft/DeveloperTools/.onnxruntime/`) and sent usage events to Microsoft. pbx now
  turns it off before the runtime loads. A folder written before this release stays until you delete it. Measured
  before and after in
  [cli-testing](https://github.com/WireCatLabs/cli-testing/blob/main/performance/search/onnx-telemetry/README.md).

## 0.14.0 — 29.11.2026

### Changed — may break callers

- **cli-core 3.2.0.** `pbx_tools_search` gives at most 5 matches, with full arguments for the first 2 and no `output`
  schema (`schema: true` with an exact name gives it). A match shows `availability` only when the command is refused
  or asks first. A listing with no words puts the upkeep commands (config, sign-in, the store, doctor and the like)
  into one `service` group.

## 0.13.0 — 28.11.2026

### Added

- **WireCat Desktop reads pbx's sign-in, MCP port and calls from pbx itself.** The manifest (`pbx --wcat-describe`)
  now names the MCP server's port, 8763, the three ways to sign in (a Master.csv file, MySQL or PostgreSQL, the
  database password typed on stdin), and the provider name `asterisk`, so Desktop opens a client's call with
  `meetings show` and `meetings transcript`. Built on `@wirecat/cli-base` 1.2.0.

### Fixed

- **asterisk's package is smaller: it no longer carries its own copy of cli-core.** Built on @wirecat/cli-core 3.0.0
  and @wirecat/cli-base 2.1.0. Needed for the WireCat store version 79 (memo became wcat).

## 0.12.0 — 27.11.2026

### Changed — may break callers

- **Built on cli-core 2.0.0.** The store migrates to version 78 on first open: agents become `agent:<id>` and sender
  bots `bot:<id>`. Once a 2.0 tool opens the store, a 1.x tool refuses it, so upgrade every WireCat CLI together.
- **A new profile's calls are work.** pbx saved a new account as personal, beeline as work. Now both save it as work,
  so a work search (b24's `search all`) finds the calls. An account already saved keeps the scope it has.

### Fixed

- **An MP3, Ogg or FLAC recording is transcribed up to 640 MB, not 64 MB.** The owner's ruling of 27.11.2026 raised
  such caps about ten times. The one-hour limit on a recording stays. Such a file is read whole into memory.
- **The profile's store opens through cli-core's `openProfileStore`.** pbx kept its own copy. A read still finds an
  account an older build saved, under `PBX_READ_ONLY` too.
- **`bin/release` is cli-template's again.** The old copy raised the version to a minor for fixes and needed an
  `## Unreleased` section beside the `changes/` fragments.

## 0.11.0 — 25.11.2026

### Fixed

- **A read under `PBX_READ_ONLY` creates no store.** Before any sync, a read such as `meetings list` opened the shared
  store for writing and created `wirecat.db`. Now it answers from an empty store in a temporary folder, as beeline
  does. A store that needs a migration is refused under the lock, not migrated.
- **The store opens through cli-core's `openAppStore`.** pbx kept its own copy of it. Nothing changes for a user: the
  store, its provider entry and the read-only open work as before.

## 0.10.0 — 25.11.2026

### Changed — may break callers

- **Built on cli-core 1.0.0 and cli-base 1.0.0.** The store migrates to version 73 on first open: once a 1.0 tool opens
  the store, a 0.x tool refuses it, so upgrade every WireCat CLI together. The lint exception for the short `pbx`
  command is gone: cli-base 1.0 accepts it beside `wcat-pbx`.

## 0.9.0 — 19.11.2026

### Added

- **`pbx <profile> account remove` signs a profile out and forgets it on this computer.** It forgets the saved
  database or SFTP password and the profile's settings. `--keep-data` leaves its calls in the store, where search still
  finds them; `--delete-data` deletes them. It asks first, or takes `--yes`; `--dry-run` lists what it would remove.
  Why: WireCat Desktop removes an account with this command, and pbx could only sign out with `session end`. The
  password itself stays valid on the server: only the server's owner changes it.

### Changed — may break callers

- **The MCP Registry entry asks which profiles to serve.** It started `mcp serve --profiles all`, so a client that
  installed the server from the registry reached every account on the computer without the owner choosing. Now
  `--profiles` is a required argument with the example `personal`: the client asks for one profile, a
  comma-separated list or `all`. Why: a CLI never picks an account for the owner
  ([WC-MCP-9](https://github.com/WireCatLabs/cli-base/blob/main/docs/standards/mcp.md#wc-mcp-9--a-server-serves-the-profiles-it-is-told-with-one-connection-for-each)). Watch for: a client set up from the old entry keeps `--profiles all` until it is set up again; a
  server added by hand or with `mcp config` does not change.

### Fixed

- **WireCat Desktop can remove a pbx account.** The manifest Desktop reads (`contracts/wirecat.json`) now names
  `account remove` and `session end`.

## 0.8.0 — 17.11.2026

### Changed — may break callers

- **`meetings transcribe` answers the same report as the other phone CLIs (beeline, b24).** The audio time is
  `audio_ms`, in milliseconds (was `audio_seconds`). Each failed call has its `ref`. A call with no recording is listed
  under `failed` with the reason `recording.missing`, and `without_recording` is gone.

## 0.7.2 — 16.11.2026

### Fixed

- **A call shows its direction, the employee and the caller's number in `memo context` and WireCat Desktop.** `pbx`
  kept them only in the call's details, so other tools showed a call as a bare title. A call synced before this
  version gets them on a sync that reads it again: `pbx office meetings sync --since-time <the first call's date>`.
  An internal call, between two extensions, has none. See [what you get from each call](docs/usage.md#what-you-get-from-each-call).

## 0.7.1 — 16.11.2026

### Fixed

- **A sync no longer prints the note about `asterisk.users`.** On a MySQL source that may not read FreePBX's
  `asterisk.users`, as on a plain Asterisk, every sync printed that the extension names were not read, cron runs too.
  Now the check in `pbx office setup`, `session start` and `session status --check` prints the note once, where you
  are looking, and a sync stays quiet. A grant given later works on the next sync. See
  [names of the extensions](docs/installation.md#names-of-the-extensions).
- **The docs say WireCat Desktop plays a call's recording.** Desktop plays it on the call's card when the recordings
  folder is on this computer, and the link `meetings show` prints opens the call. A recording read over SFTP stays on
  the phone system.

## 0.7.0 — 16.11.2026

### Added

- **`pbx office setup` connects a profile question by question, and WireCat Desktop draws the same flow.** It asks
  where the call records are (Master.csv, MySQL or MariaDB, PostgreSQL), whether the files are on this computer or
  on the PBX over SFTP, the database through the PBX's SSH server when it listens only there, the recordings folder
  and the countries of the phone lines. It reads the newest hour of calls to check the answers, the same check as
  `session start`, and saves the settings and the passwords only when that works. A refused password or setting
  takes it back to the step that has it. `setup show --json`, `setup apply --dry-run` and
  `setup run apply --answer-stdin` give the same flow to WireCat Desktop, in English, Russian and Spanish. See
  [install and connect](docs/installation.md#connect-from-the-terminal).
- **A changed server never gets the old password.** When `setup` changes a database, SSH or SFTP server, its port,
  its user, or the source, a password left empty is refused (`validation_error`, `param` names the input) instead
  of the kept one being tried on the new place.
- **An unconnected profile points to `setup`.** The message of a profile that was never connected, and the first
  screen of `pbx`, name `pbx <profile> setup`.
- **`extension_names` names the employees who never place a call.** Set it as `101=Anna Smirnova,103=Vera Orlova`,
  or in `pbx office setup` and WireCat Desktop. Before, an extension got a name only from the caller ID of a call it
  placed, so `stats calls show` listed an employee who only answers as a bare number. A name set here wins. See
  [names of the extensions](docs/installation.md#names-of-the-extensions).
- **FreePBX's own names of the extensions.** On a FreePBX MySQL, `pbx` reads `asterisk.users` with the same database
  user, the two columns `extension` and `name` only, so the admin grants access to those columns and never to the
  phones' passwords in the same table. A user without that grant syncs as before; each sync prints one note. The order:
  `extension_names`, then FreePBX, then the caller ID.

### Changed — may break callers

- **`phone_region` also takes a list.** The setup flow keeps the chosen countries as a list (`["RU","ES"]`), and
  `config set phone_region es,ru` now does too. A comma-separated text set earlier reads as before.

### Fixed

- **A sync no longer drops an extension's name from a call it reads again.** When the records read this time held no
  call that named the extension, the call kept no name for it; it now keeps the name it was saved with.

## 0.6.1 — 16.11.2026

### Fixed

- **`session start` no longer waits for ever on a pipe that stays open.** It reads one line per password it needs and
  stops there, so a program that keeps stdin open after the last password, as WireCat Desktop once did, gets its
  answer. A pipe that sends nothing gives up after 30 seconds with "no password was given".
- **A profile that was never connected says so.** `meetings sync` and the other commands that read the phone system
  no longer ask for `cdr_csv_path` on a profile with no source settings of its own. They say the profile is not
  connected, point to [install and connect](docs/installation.md), and list the profiles on this computer. A
  profile that chose `cdr_source csv` still gets the missing setting by name. The reason stays
  `source.not-configured`.
- **The docs:** troubleshooting names the reason `network.failed`, as the error gives it; the settings and security
  pages have a contents list; the MCP server, the run record and the files on this computer have their own sections
  on the security page, out of "Recordings and consent"; two code spans no longer break across a line.

## 0.6.0 — 15.11.2026

### Added

- **`stats calls show` counts the stored calls.** It gives the calls by direction and outcome, per employee, by hour
  and by day, the missed incoming calls and whether the client was called back, and the short calls. It reads only
  the local store. See [a report of the week](docs/usage.md#a-report-of-the-week).
- **`search meetings` finds a call by what was said.** By words, and with `--model embeddinggemma` by meaning too,
  with a text model on this computer. `meetings embed --yes` builds the search data ahead of time, one batch per run.
  `models list` and `models download` now also offer the text models. See
  [find calls by what was meant](docs/usage.md#find-calls-by-what-was-meant).
- **`tags add`, `tags remove` and `tags list` mark calls.** `tags add complaint --matching "refund OR complaint"`
  marks every call the search finds, and a rerun marks only the new ones; `--meeting <id>` marks one call. See
  [mark every call about refunds](docs/usage.md#mark-every-call-about-refunds).
- **A database that listens only on the phone system is reached through its SSH.** Set `db_ssh_host`, `db_ssh_user`
  and a key file in `db_ssh_key_path`, or a password; the server's key is pinned in `db_ssh_host_key` first. `pbx`
  opens the tunnel for each command and closes it after. See
  [a database behind the phone system's SSH](docs/installation.md#a-database-behind-the-phone-systems-ssh).
- **A profile can keep more than one password.** A database profile can sign in to SFTP or SSH with a password too.
  `session start` asks each password it needs; piped, one per line. They are kept in the profile's one keyring
  entry.
- **Cloud transcription, for one profile at a time.** `config set transcribe_engine openai` sends the speech of the
  recordings to OpenAI in place of the local model, with the key in `OPENAI_API_KEY`. The run says where the audio
  goes before the first piece leaves. It stays off unless the profile's own settings turn it on. See
  [cloud transcription](docs/installation.md#cloud-transcription).
- **`meetings show` prints a WireCat Desktop link for the call** in the terminal, `wirecat://open/v1/meeting/…`. It
  opens the call once Desktop supports links to calls.
- **`meetings show` names each recording's file on this computer** in `local_path`, so WireCat Desktop can play it.
  It is `null` when the recording is read over SFTP. This comes with cli-core 0.668.0.
- **Master.csv and the recordings of any size over SFTP.** They are read in pieces, and a connection that breaks is
  opened again where it stopped. A recording on the phone system is copied into a private temporary file for the
  time it is read, and deleted after. A WAV, GSM or M4A recording of any size is transcribed, up to an hour of audio.
- **A stereo WAV, GSM or M4A recording keeps its two channels,** so `recordings_channels` names the caller and the
  employee on each line for these formats too.

### Changed — may break callers

- **A stereo WAV, GSM or M4A call is transcribed as two channels.** Its lines say `Channel 1` and `Channel 2`, or the
  names `recordings_channels` gives, where they were one mixed text. `meetings transcribe --replace` does it for the
  calls already transcribed.
- **An MP3, Ogg or FLAC recording can be up to 64 MB,** not 256 MB. That is more than an hour at usual phone quality,
  and a recording longer than an hour was never transcribed.
- **The run record names the database's requests `sql.connect`, `sql.columns` and `sql.rows`,** not `cdr.connect`,
  `cdr.columns` and `cdr.rows`. A database that does not answer in time now has the reason `db.timeout`, and one that
  cannot be reached `network.failed`.

## 0.5.0 — 14.11.2026

### Added

- **A transcript can name who said each line.** Set `recordings_channels` to `caller,employee` or `employee,caller`,
  as your dialplan records the two sides, and each line of a stereo MP3, Ogg or FLAC recording names the caller by
  name and number, or the employee by extension and name. Without the setting the lines say `Channel 1` and
  `Channel 2`, as before. `meetings transcribe --replace` labels the calls already transcribed. A call imported by
  an earlier version gets the caller's number in its label only after a sync reads it again: run `meetings sync`
  with `--since-time` at your first call before `--replace`. A WAV, GSM or M4A recording is still one mixed track.
  See [transcribe](docs/installation.md#transcribe).
- **Master.csv of any size.** A `Master.csv` on this computer or in a mounted folder is read line by line, so a file
  over 512 MB is no longer refused, and only the calls a sync needs stay in memory. Over SFTP it is still read whole,
  up to 512 MB.
- **Hour-long recordings in WAV, GSM and M4A.** These recordings can be up to 2 GB, instead of 256 MB, so an hour of
  48 kHz stereo WAV is transcribed. Every recording can still be up to one hour, and MP3, Ogg and FLAC up to 256 MB.
- A call's metadata keeps the caller's number as `client`, the same form as in its title.

### Changed — may break callers

- **`meetings list` and `meetings show` take `--backend archive|server|both`** (cli-core 0.663.0, was 0.656.0).
  pbx does not ask Asterisk from these commands, so both answer from the store and say so in `missing`.
  `meetings show` takes the call's number, its `meeting:` ref or Asterisk's own id.
- **The `meetings` and `events` commands take the program's `--json [fields]` and `--jsonl`.** They no longer have
  on/off flags of their own, so `meetings list --json id,title` keeps those fields.
- **A list without `--limit` shows the profile's `defaults.limit`, 20 unless set.** This holds for `meetings list`,
  `events list`, `search meetings` and `runs list`; the meetings lists showed 100 before.
- **A list query's dates read the computer's zone, not UTC** (`started_at:today`).
- **A `readonly` level no longer stops `meetings sync`.** It only copies call records into the local store; `deny`
  still refuses it.
- **Every time flag takes one grammar** (cli-base 0.100.0, was 0.98.0): ISO with or without seconds and zone, a date
  alone, `today`, `yesterday`, or `30m`, `2h`, `7d` ago. `meetings sync --since-time 2h` now works.

### Fixed

- The README's limits and the overview's "What it does not do yet" say first what you can do, then what not, in
  plain words: the three call record sources `pbx` reads, SFTP and the one saved password, who said what in mono
  and stereo recordings, and the sizes. [Install and connect](docs/installation.md#connect-in-wirecat-desktop)
  names the **Countries of your phone lines** field of WireCat Desktop's connect form.

## 0.4.0 — 14.11.2026

### Added

- Each call's description says what became of it, for `meetings show`, WireCat Desktop and an agent: `Incoming
  call to 600: answered by 101 Анна Смирнова after 0:03, talk 0:24. 102 Борис Кузнецов did not answer.`
- `phone_region` takes several countries, `es,ru`, for an office whose phone lines serve more than one. A number
  written without `+` is read in the country it fits; one that fits two of them is kept as written, linked to no
  one, and `meetings sync` says how many callers that left. See
  [numbers, directions and people](docs/installation.md#numbers-directions-and-people).

### Changed — may break callers

- One call is one meeting. Every CDR row of a call (a ring group's members, a queue, a transfer) is joined by its
  `linkedid`, and the meeting's id is that `linkedid`. Its people are the caller, the employee who placed it and each
  one who answered; its metadata says what became of it (`outcome`: answered, voicemail, busy, no_answer, failed),
  who placed it (`placedBy`), who answered (`answeredBy`), who rang without answering (`rang`), what was dialled,
  the wait before the first answer (`waitMs`), the talk time (`talkMs`) and every leg. The one-row meetings of 0.3.0 and older are marked
  deleted once a sync reads their rows again into a call; `meetings sync --since-time <first call>` reads them all.
  A transcript made of a row meeting is made again by `meetings transcribe`.
- An employee's identity is now `extension:<profile>/<number>` (was `extension:<number>`), so extension 101 of one
  profile and 101 of another are two people, not one. A script that looked people up by `extension:101` adds the
  profile: `extension:office/101`.
- A ring group's or queue's member who answered is named by the channel that reached them (`Local/101@…`), not by the
  group's number (`600`), and employees are named from the caller ID of the calls they make.
- `meetings show --json` answers `{ "item": { … } }`; 0.3.0 wrapped the meeting twice, as `item.item`.
- **Built on cli-core 0.656.0** (was 0.648.0). See the
  [cli-core changelog](https://github.com/WireCatLabs/cli-core/blob/main/CHANGELOG.md).

### Fixed

- WireCat Desktop and the README link to the guide on [wirecat.dev](https://wirecat.dev/en/docs/pbx), now that it is
  published, instead of the README on GitHub.
- A caller is linked to the CRM contact or messenger person with the same mobile number, as Beeline's are: the
  caller's participant now carries its phone number.
- A recording with nothing but its header, which MixMonitor leaves when nobody talked, is no longer linked or sent to
  transcription.
- A build starts from an empty `dist/`, so a renamed file no longer ships: 0.3.0 carried an unused
  `dist/bin/asterisk.js`.
- **Sync runs on a fresh install.** A shared WireCat config (`~/.config/WireCat/config.json`) that could not be
  read (a byte-order mark, broken JSON, a folder in its place, an older `setup` shape) made every WireCat tool
  read-only and refused `sync`. Now only the owner's own "read only" answer limits a tool, and even then a sync runs:
  it only reads the service into the local store (cli-core 0.656.0).
- The guide starts with what you get from your calls and the work an agent can take over: the overview says what
  `pbx` does and does not do yet, [install and connect](docs/installation.md) is one page from installation to
  the first sync, in WireCat Desktop or a terminal, and [use it](docs/usage.md) is built around a team's daily
  tasks, with requests to copy and a schedule.

## 0.3.0 — 13.11.2026

### Changed — may break callers

- The command is now `pbx`, also installed as `wcat-pbx`. `asterisk` hid the PBX's own program on a server that runs
  both. Variables start with `PBX_` (`PBX_PROFILE`, `PBX_READ_ONLY`), the MCP entry is `pbx-<profile>`, and its tools
  are `pbx_read`, `pbx_write` and `pbx_tools_search`. The package, its settings and the saved passwords keep the name
  `asterisk-cli`, so nothing is set up again.

## 0.2.0 — 13.11.2026

### Added

- `files_from sftp` reads `Master.csv` and the recordings on the PBX over SFTP, read only, through cli-core's SFTP
  client: retries for a dropped connection, timeouts, and each request in the run's trace. The server's key is pinned
  with `sftp_host_key` before any password or key is sent; the first `session start` shows the fingerprint to check.
  See [connect your Asterisk](docs/asterisk.md#files-on-the-pbx-over-sftp).

### Fixed

- `phone_region` now makes numbers international for every country, not only `ru`: the rules are cli-core's (0.648.0).

## 0.1.0 — 13.11.2026

### Added

- Started from `@wirecat/cli-template` 0.23.0.
- Asterisk call records as meetings in the WireCat store: `meetings sync` reads `Master.csv` or a MySQL, MariaDB or
  PostgreSQL CDR table, read only, one meeting per CDR row, so the legs of a transferred call stay apart.
- A call's recording is found by FreePBX's `recordingfile` or by its `uniqueid`, and linked by its path; a file still
  being written waits for the next sync.
- `meetings transcribe` turns recordings into text with a local speech model, once per unchanged file.
- `session start` checks the source and keeps a database password in the keyring; a local `Master.csv` needs none.
- Outside numbers are kept in the international form with `phone_region`, as the other WireCat tools keep them.
- `examples/` holds a made-up Master.csv and two short recordings.
