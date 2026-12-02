### Fixed

- **The skill sends "what did the caller say" to `wcat` first.** An agent picks one skill by its description, and the
  old one claimed every question about the company's calls for `pbx`. The description now keeps `pbx` for importing,
  transcribing, counting and marking calls, and sends finding what was said to `wcat search all`. `pbx`'s own search
  and reads stay the fallback without wcat.
