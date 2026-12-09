import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { type ElsewhereContext, fetchesOnly, fetchesOnlyAt, isOtherServiceCall } from "@wirecat/cli-core"
import type { Command } from "commander"
import { describe, expect, it } from "vitest"
import { createProgram } from "./program.js"

const PATH = ["meetings", "transcribe"]

const at = (root: Command): Command => {
  let command = root
  for (const word of PATH) command = command.commands.find((one) => one.name() === word) as Command
  return command
}

const contextWith = (configured: Record<string, unknown>, shared?: "local" | "openai"): ElsewhereContext => {
  const folder = mkdtempSync(join(tmpdir(), "pbx-elsewhere-"))
  if (shared) writeFileSync(join(folder, "config.json"), JSON.stringify({ speech: { engine: shared } }))
  return { env: { WIRECAT_CONFIG_DIR: folder, MESSAGING_STORE: join(folder, "messages.db") }, configured }
}

describe("meetings transcribe leaves this computer only with a cloud engine", () => {
  const root = createProgram()
  const transcribe = at(root)

  it.each([
    ["the profile's transcribe_engine openai", contextWith({ transcribe_engine: "openai" })],
    ["wcat models speech openai", contextWith({}, "openai")],
  ])("%s makes it processed elsewhere, so MCP runs it in the service lane", (_, context) => {
    expect(isOtherServiceCall(transcribe, context)).toBe(true)
    expect(fetchesOnlyAt(root, () => context)(PATH)).toBe(false)
  })

  it.each([
    ["no engine chosen", contextWith({})],
    ["the profile's local engine over a shared openai", contextWith({ transcribe_engine: "local" }, "openai")],
  ])("%s keeps it a fetch", (_, context) => {
    expect(isOtherServiceCall(transcribe, context)).toBe(false)
    expect(fetchesOnlyAt(root, () => context)(PATH)).toBe(true)
  })

  it("counts as leaving where no settings are at hand", () => {
    expect(fetchesOnly(transcribe)).toBe(false)
    expect(isOtherServiceCall(transcribe)).toBe(true)
  })
})
