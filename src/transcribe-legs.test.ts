import { readFileSync } from "node:fs"
import { join } from "node:path"
import { CliError, type KeyringStore } from "@wirecat/cli-base"
import { beforeEach, expect, it } from "vitest"
import type { Speech } from "./commands/transcribe.js"
import { asteriskFolder, configure, fakeSpeech, freshFolders, runCli } from "./testing/harness.js"

const EXAMPLES = new URL("../examples/", import.meta.url)
const MASTER = readFileSync(new URL("Master.csv", EXAMPLES), "utf8")
const WAV = readFileSync(
  new URL("monitor/2026/10/31/in-74950000000-79000000001-20261031-120000-1761901200.11.wav", EXAMPLES),
)
const TRANSFERRED = "+79000000004 → 103"

/** The example office, its transferred call with a uniqueid and a recording per leg, and only `calls` of its rows. */
const office = async (calls: string) => {
  const lines = MASTER.trim()
    .split("\n")
    .filter((line) => new RegExp(calls).test(line))
    .map((line) => (line.endsWith(",42") ? line.replace('"1761912000.41"', '"1761912064.42"') : line))
  const names = ["1761901200.11", "1761904800.21", "1761912000.41", "1761912064.42"]
  const root = asteriskFolder({
    "Master.csv": `${lines.join("\n")}\n`,
    ...Object.fromEntries(names.map((name) => [`monitor/2026/10/31/call-${name}.wav`, WAV])),
  })
  await configure({
    cdr_csv_path: join(root, "Master.csv"),
    recordings_path: join(root, "monitor"),
    cdr_timezone: "Europe/Moscow",
    phone_region: "ru",
  })
  const synced = await runCli(["office", "meetings", "sync", "--since-time", "2026-10-01T00:00:00Z", "--json"])
  expect(synced.code, synced.err).toBe(0)
}

const transcribe = (speech: Speech, ...args: string[]) =>
  runCli(["office", "meetings", "transcribe", ...args, "--json"], { speech })

beforeEach(freshFolders)

it("puts each leg's recording of a transferred call into its transcript, one after the other", async () => {
  await office("79000000004")
  let heard = 0
  const speech = fakeSpeech({
    recognizeLocalPieces: async () => [{ start: 1, end: 3, text: heard++ === 0 ? "соединяю" : "отдел доставки" }],
  })
  const done = await transcribe(speech)
  expect(done.code, done.err).toBe(0)
  expect(done.json().item).toMatchObject({ transcribed: 1, failed: [], remaining: 0 })
  const listed = (await runCli(["office", "meetings", "list", "--json"])).json().items as {
    id: string
    title: string
  }[]
  const call = listed.find(({ title }) => title === TRANSFERRED)
  const vtt = await runCli(["office", "meetings", "export", call?.id ?? "", "--format", "vtt", "--json"])
  const { content } = vtt.json().item as { content: string }
  expect(content).toMatch(/00:00:01\.000 --> 00:00:03\.000\s+соединяю/)
  expect(content).toMatch(/00:00:11\.000 --> 00:00:13\.000\s+отдел доставки/)
  expect((await transcribe(speech)).json().item).toMatchObject({ transcribed: 0, failed: [] })
})

it("answers with the calls it finished when the time limit cuts the next one", async () => {
  await office("79000000001|89000000002")
  let heard = 0
  const recognizeLocalPieces = ((_model: string, _pcm: unknown, { signal }: { signal?: AbortSignal } = {}) =>
    heard++ === 0
      ? Promise.resolve([{ start: 0, end: 2, text: "Здравствуйте" }])
      : new Promise<never>((_, reject) =>
          signal?.addEventListener("abort", () => reject(signal.reason)),
        )) as Speech["recognizeLocalPieces"]
  const done = await transcribe(fakeSpeech({ recognizeLocalPieces }), "--timeout", "9s")
  expect(done.code, done.err).toBe(0)
  expect(done.json()).toMatchObject({
    item: { transcribed: 1, failed: [], remaining: 1, stopped: true },
    meta: { complete: false },
    next: [{ step: "transcribe.continue" }],
  })
}, 30_000)

it("session list names a profile whose password the keyring withholds, beside the others", async () => {
  await configure({ cdr_csv_path: "/var/log/asterisk/cdr-csv/Master.csv" })
  expect((await runCli(["db", "config", "set", "cdr_source", "mysql", "--json"])).code).toBe(0)
  const locked = (): never => {
    throw new CliError("provider_unavailable", "the keyring is locked", { reason: "credentials.unreachable" })
  }
  const keyring: KeyringStore = { get: locked, set: locked, delete: locked }
  const list = await runCli(["session", "list", "--json"], { keyring })
  expect(list.code, list.err).toBe(0)
  expect((list.json().items as { profile: string }[]).map(({ profile }) => profile).sort()).toEqual(["db", "office"])
  expect(list.json().items).toContainEqual(
    expect.objectContaining({ profile: "db", signed_in: null, error: expect.stringContaining("keyring") }),
  )
})
