### Added

- **`pbx store migrate`, `pbx store info` and `pbx store recover`.** A search that finds the local store behind this
  build says to run `pbx store migrate`, and this CLI had no such command. A damaged store now names `pbx store
  recover`.

### Fixed

- **A read-only open no longer builds indexes**, so the first search after an upgrade reads the store as it is.
