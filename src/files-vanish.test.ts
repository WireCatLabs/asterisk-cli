import { mkdtempSync, writeFileSync } from "node:fs"
import type * as Promises from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, it, vi } from "vitest"
import { localFiles } from "./files.js"

vi.mock("node:fs/promises", async (original) => {
  const real = await original<typeof Promises>()
  return {
    ...real,
    stat: async (path: string) => {
      if (path.endsWith("gone.wav")) throw Object.assign(new Error("gone"), { code: "ENOENT" })
      return real.stat(path)
    },
  }
})

it("a file that goes away while its folder is listed does not hide the others", async () => {
  const root = mkdtempSync(join(tmpdir(), "asterisk-files-"))
  for (const name of ["kept.wav", "gone.wav"]) writeFileSync(join(root, name), "RIFF")
  expect((await localFiles().list(root)).map(({ name }) => name)).toEqual(["kept.wav"])
})
