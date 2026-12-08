### Added

- **Search by meaning embeds on the GPU, 3-5x faster where a GPU answers.** `embeddinggemma-gpu` is the default text
  model now. The first use downloads it (334 MB) and llama.cpp (46-89 MB). The store moves to it one part per sync,
  and search reads the earlier vectors until the move is done. A model chosen with `models set` never moves.
- **Write switches.** `pbx config set writes off` stops pbx's writes, `pbx config set writes.all off` stops every
  WireCat tool's. A refused write names the line the owner runs to allow it.
- **The MCP server runs calls side by side**: a search no longer waits behind a sync.
- **`mcp add hermes`** adds pbx's MCP server to Hermes Agent.

### Fixed

- **pbx and wcat no longer embed one shared store again and again.** wcat moves a shared store to the new default
  model and drops the old vectors. pbx on the older core embedded them again, in a loop with wcat. pbx also reads a
  store that newer WireCat tools have migrated.
- **`PBX_TOKEN` no longer writes as the wrong account.** With several profiles on the computer, a write refuses the
  variable and names the profiles; reads go on.
- Built on @wirecat/cli-core 3.17.5 and @wirecat/cli-base 3.3.1 (were 3.12.10 and 3.2.5).
