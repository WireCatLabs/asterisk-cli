import { chmodSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { transcriptionRun } from "@wirecat/cli-core"
import { beforeEach, expect, it } from "vitest"
import { IDENTITY } from "./identity.js"
import { asteriskFolder, configure, fakeSpeech, freshFolders, runCli } from "./testing/harness.js"

const EXAMPLES = new URL("../examples/", import.meta.url)
const IN_CALL = "monitor/2026/10/31/in-74950000000-79000000001-20261031-120000-1761901200.11.wav"
const OUT_CALL = "monitor/2026/10/31/out-89000000002-102-20261031-130000-1761904800.21.wav"

let root = ""

beforeEach(async () => {
  freshFolders()
  const wav = readFileSync(new URL(IN_CALL, EXAMPLES))
  root = asteriskFolder({
    "Master.csv": readFileSync(new URL("Master.csv", EXAMPLES), "utf8"),
    [IN_CALL]: wav,
    [OUT_CALL]: wav,
  })
  await configure({
    cdr_csv_path: join(root, "Master.csv"),
    recordings_path: join(root, "monitor"),
    cdr_timezone: "Europe/Moscow",
    phone_region: "ru",
  })
})

const sync = () => runCli(["office", "meetings", "sync", "--since-time", "2026-10-01T00:00:00Z", "--json"])

// Windows has no mode that withholds a folder from its owner.
it.skipIf(process.platform === "win32")("a sync that may not read the recordings says it is not complete", async () => {
  const folder = join(root, "monitor/2026/10/31")
  chmodSync(folder, 0o000)
  const partial = await sync()
  chmodSync(folder, 0o755)
  expect(partial.code, partial.err).toBe(0)
  expect(partial.json()).toMatchObject({
    item: { meetings: 5, failed: 5 },
    meta: { complete: false, issues: [{ code: "provider_error", source: "asterisk" }] },
  })
  const whole = (await sync()).json()
  expect(whole).toMatchObject({ meta: { complete: true } })
  expect(whole.item).not.toHaveProperty("failed")
})

it("a silent call does not hold the queue: the next run hears the older ones, a second run at once is refused", async () => {
  expect((await sync()).code).toBe(0)
  let silent = true
  const speech = fakeSpeech({
    recognizeLocalPieces: async () => (silent ? [] : [{ start: 0, end: 3, text: "оплатим в пятницу" }]),
  })
  const transcribe = async () => {
    const done = await runCli(["office", "meetings", "transcribe", "--max-meetings", "1", "--json"], { speech })
    expect(done.code, done.err).toBe(0)
    const { transcribed, failed } = done.json().item as { transcribed: number; failed: { reason: string }[] }
    return [transcribed, failed.filter(({ reason }) => reason !== "recording.missing").length]
  }
  expect(await transcribe()).toEqual([0, 1])
  silent = false
  expect(await transcribe()).toEqual([1, 0])
  const listed = (await runCli(["office", "meetings", "list", "--json"])).json().items as {
    id: string
    title: string
  }[]
  const older = listed.find(({ title }) => title === "+79000000001 → 101")
  const shown = await runCli(["office", "meetings", "transcript", older?.id ?? "", "--json"])
  expect(shown.out).toContain("оплатим в пятницу")

  const other = await transcriptionRun({ app: IDENTITY, profile: "office", env: process.env })
  const refused = await runCli(["office", "meetings", "transcribe", "--json"], { speech })
  await other.end()
  expect(refused.json()).toMatchObject({ error: { reason: "file.locked" } })
  expect(await transcribe()).toEqual([1, 0])
})
