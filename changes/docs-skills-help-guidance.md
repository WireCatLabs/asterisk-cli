### Fixed

- **The agent skill sends searches to `wcat` first and gives the usual read in six steps.** It says
  `wcat search all` searches the calls together with mail, chats and notes, and keeps `pbx` for importing,
  transcribing, counting and marking calls. It no longer points an agent at the whole `commands --json` tree.
