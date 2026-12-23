import { readFileSync } from "node:fs"
import { join } from "node:path"
import { memoryKeyring } from "@wirecat/cli-base"
import { beforeEach, expect, it } from "vitest"
import { csvLines } from "./cdr/csv.js"
import type { RawRow } from "./cdr/record.js"
import { fakeTable, PASSWORD } from "./testing/fakes.js"
import { asteriskFolder, configure, freshFolders, runCli } from "./testing/harness.js"

const MASTER = readFileSync(new URL("../examples/Master.csv", import.meta.url), "utf8")

const office = async (csv: string) => {
  const root = asteriskFolder({ "Master.csv": csv })
  await configure({ cdr_csv_path: join(root, "Master.csv"), cdr_timezone: "Europe/Moscow", phone_region: "ru" })
}

interface Listed {
  title: string
  started_at: string
  ended_at: string | null
}

const sync = async (since: string, options: Parameters<typeof runCli>[1] = {}) => {
  const synced = await runCli(["office", "meetings", "sync", "--since-time", since, "--json"], options)
  expect(synced.code, synced.err).toBe(0)
  return synced
}

const listed = async () =>
  (await runCli(["office", "meetings", "list", "--limit", "50", "--json"])).json().items as Listed[]

/** Master.csv as cdr_csv writes it with fewer of its optional columns. */
const withColumns = (count: number) =>
  [...csvLines(MASTER)]
    .map((line) =>
      line
        .slice(0, count)
        .map((field) => `"${field.replaceAll('"', '""')}"`)
        .join(","),
    )
    .join("\n")

beforeEach(freshFolders)

it.each([
  { layout: "the default columns, no uniqueid", columns: 16, calls: 6 },
  { layout: "loguniqueid", columns: 17, calls: 5 },
  { layout: "loguniqueid and loguserfield", columns: 18, calls: 5 },
  { layout: "every column", columns: 21, calls: 5 },
])("keeps the calls a sync saved: $layout", async ({ columns, calls }) => {
  await office(withColumns(columns))
  for (const _ of [1, 2]) {
    expect((await sync("2026-10-01T00:00:00Z")).json().item).toMatchObject({ meetings: calls })
    expect(await listed()).toHaveLength(calls)
  }
})

const transferred = async () => {
  const found = (await listed()).find(({ title }) => title.startsWith("+79000000004"))
  return { ...found, updated_at: null, updated_at_local: null }
}

const WHOLE = { title: "+79000000004 → 103", started_at: "2026-10-31T12:00:00.000Z" }

it("a sync that starts between the legs of a transferred call reads the whole call from Master.csv", async () => {
  await office(MASTER)
  await sync("2026-10-01T00:00:00Z")
  const before = await transferred()
  expect(before).toMatchObject(WHOLE)
  // --since-time goes six hours back itself: 18:01 begins at 12:01, after the first leg and before the second.
  await sync("2026-10-31T18:01:00Z")
  expect(await transferred()).toEqual(before)
})

it("a sync that starts between the legs of a transferred call reads the whole call from the CDR table", async () => {
  const leg = (calldate: string, extension: string, duration: number, sequence: number): RawRow => ({
    calldate,
    clid: '"Petr Testov" <79000000004>',
    src: "79000000004",
    dst: "74950000000",
    dcontext: "from-trunk",
    channel: "PJSIP/trunk-00000007",
    dstchannel: `PJSIP/${extension}-00000008`,
    lastapp: "Dial",
    duration,
    billsec: duration - 4,
    disposition: "ANSWERED",
    uniqueid: "1761912000.41",
    linkedid: "1761912000.41",
    sequence,
  })
  await configure({
    cdr_source: "mysql",
    db_host: "pbx.example.test",
    db_name: "asteriskcdrdb",
    db_user: "wirecat_reader",
    cdr_timezone: "Europe/Moscow",
    phone_region: "ru",
  })
  const table = fakeTable(undefined, [
    leg("2026-10-31 15:00:00", "101", 64, 41),
    leg("2026-10-31 15:01:04", "103", 244, 42),
  ])
  const keyring = memoryKeyring({ "asterisk-cli:token:office": PASSWORD })
  await sync("2026-10-01T00:00:00Z", { keyring, sql: table.open })
  const before = await transferred()
  expect(before).toMatchObject(WHOLE)
  await sync("2026-10-31T18:01:00Z", { keyring, sql: table.open })
  expect(await transferred()).toEqual(before)
})

it("a sync brings no call that ended before its window", async () => {
  await office(MASTER)
  await sync("2026-10-31T18:01:00Z")
  expect((await listed()).map(({ title }) => title).sort()).toEqual(["+79000000004 → 103", "101 → 102"])
})

it("keeps a call that goes on over the end of summer time, with its length from the CDR's duration", async () => {
  const [line] = MASTER.split("\n") as [string]
  await office(
    `${line
      .replace("2026-10-31 12:00:00", "2026-10-25 02:55:00")
      .replace("2026-10-31 12:00:05", "2026-10-25 02:55:10")
      .replace("2026-10-31 12:03:05", "2026-10-25 02:05:00")
      .replace(",185,180,", ",600,590,")}\n`,
  )
  await configure({ cdr_timezone: "Europe/Madrid" })
  const synced = await sync("2026-10-01T00:00:00Z")
  expect(synced.json().item).toMatchObject({ meetings: 1, warnings: [] })
  const [call] = await listed()
  expect(Date.parse(call?.ended_at as string) - Date.parse(call?.started_at as string)).toBe(600_000)
})
