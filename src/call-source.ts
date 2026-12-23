import {
  e164Of,
  type MeetingSave,
  type MeetingSource,
  type MeetingStore,
  type SourceMeeting,
  type SourceParticipant,
} from "@wirecat/cli-core"
import { isDialable, type Party } from "./cdr/call.js"
import { callsOf, extensionNames, type Leg, type PhoneCall } from "./cdr/calls.js"
import type { CdrRow } from "./cdr/record.js"
import type { Recording } from "./recordings.js"

export const PROVIDER_NAME = "asterisk"

const DIRECTIONS = { incoming: "in", outgoing: "out", internal: null } as const

/**
 * Each sync reads again the six hours before its cursor: a CDR row is written when the call ends, with the call's start
 * time, so a call that was going on when the last sync read is found the next time. Six hours is our choice, longer
 * than any business call.
 */
export const OVERLAP_MS = 6 * 60 * 60 * 1000

export interface CdrRows {
  /** The rows that started at `since` or later, and how many rows could not be read. */
  rows(since: number): Promise<{ rows: CdrRow[]; skipped: number }>
  /** The PBX's own names of its extensions; null when they could not be read. */
  names?(): Promise<ReadonlyMap<string, string> | null>
}

export interface CallSourceOptions {
  /** The profile: extension 101 of one PBX is not extension 101 of another. */
  profile: string
  /** The countries of numbers written without `+`. */
  phoneRegions: readonly string[]
  extension: RegExp
  recording?: ((row: CdrRow) => Promise<Recording | null>) | undefined
  /** Told how many rows were unreadable, so the run shows it. */
  skipped?: (count: number) => void
  /** Told how many callers' numbers fit more than one of the countries and were left as written. */
  ambiguous?: (count: number) => void
  /** The owner's names of extensions, above the PBX's and the caller ID's. */
  extensionNames?: ReadonlyMap<string, string>
  /** The names a call's extensions were saved with, by the call's id: what a resync falls back to. */
  storedNames?: (callId: string) => Promise<ReadonlyMap<string, string>>
}

/** The form WhatsApp, MAX and the CRMs keep, so the caller is one `phone:` identity across them. */
/** Each country a national number fits; one written with `+` or `00` names its own. */
const readings = (number: string, regions: readonly string[]) =>
  new Set(
    (regions.length ? regions : [undefined])
      .map((region) => e164Of(number, region))
      .filter((one): one is string => typeof one === "string"),
  )

/** A number two of the countries read differently is left as written: a wrong guess joins a stranger's contact. */
const e164 = (number: string, regions: readonly string[]) => {
  const found = readings(number, regions)
  return found.size === 1 ? ([...found][0] as string) : null
}

const ambiguous = (calls: readonly PhoneCall[], regions: readonly string[]) =>
  new Set(
    calls
      .map(({ client }) => client?.number)
      .filter((number): number is string => !!number && readings(number, regions).size > 1),
  ).size

const legOf = ({ row }: Leg) => ({
  uniqueid: row.uniqueid,
  sequence: row.sequence,
  start: new Date(row.start).toISOString(),
  answer: row.answer === null ? null : new Date(row.answer).toISOString(),
  end: row.end === null ? null : new Date(row.end).toISOString(),
  src: row.src,
  dst: row.dst,
  channel: row.channel,
  dstchannel: row.dstchannel,
  dcontext: row.dcontext,
  lastapp: row.lastapp,
  disposition: row.disposition,
  billMs: row.billMs,
})

const titleOf = (call: PhoneCall, regions: readonly string[]) => {
  const [first] = call.legs as [Leg, ...Leg[]]
  const to = call.answeredBy.at(-1) ?? (call.rang.length === 1 ? call.rang[0] : null) ?? call.dialed
  const from = call.placedBy ?? first.call.from?.number
  const label = (number: string | null | undefined, internal: boolean) =>
    !number ? "?" : internal ? number : (e164(number, regions) ?? number)
  return call.direction === "outgoing"
    ? `${label(from, true)} → ${label(call.client?.number, false)}`
    : `${label(from, call.direction === "internal")} → ${label(to, true)}`
}

const clock = (ms: number) => {
  const seconds = Math.round(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
}

const OUTCOMES = { voicemail: "went to voicemail", busy: "busy", no_answer: "not answered", failed: "failed" } as const

/**
 * What became of the call, in a sentence: `meetings show`, search, Desktop and an agent read the description, never
 * the metadata.
 */
export const describe = (call: PhoneCall, names: ReadonlyMap<string, string>, regions: readonly string[]): string => {
  const who = (number: string) => [number, names.get(number)].filter(Boolean).join(" ")
  const caller = call.placedBy
  const kinds: Record<string, string> = {
    incoming: "Incoming call",
    outgoing: "Outgoing call",
    internal: "Internal call",
  }
  const kind = kinds[call.direction ?? ""]
  const target =
    call.direction === "outgoing"
      ? call.client
        ? (e164(call.client.number, regions) ?? call.client.number)
        : null
      : call.dialed
  const head = `${kind ?? "Call"}${target ? ` to ${target}` : ""}`
  const placed = caller ? ` from ${who(caller)}` : ""
  const rang = call.rang.map(who).join(", ")
  const answered =
    call.outcome === "answered"
      ? `answered${call.direction === "outgoing" ? "" : ` by ${call.answeredBy.map(who).join(", then ")}`}` +
        `${call.waitMs === null ? "" : ` after ${clock(call.waitMs)}`}, talk ${clock(call.talkMs ?? 0)}` +
        (rang ? `. ${rang} did not answer` : "")
      : `${OUTCOMES[call.outcome]}${rang ? `${call.outcome === "busy" ? " at" : " after ringing"} ${rang}` : ""}`
  return `${head}${placed}: ${answered}.`
}

const meetingOf = (call: PhoneCall, regions: readonly string[], names: ReadonlyMap<string, string>): SourceMeeting => {
  const [first] = call.legs as [Leg, ...Leg[]]
  const client = call.client ? (e164(call.client.number, regions) ?? call.client.number) : null
  return {
    series: null,
    // The columns cli-core shows on every phone line's call: memo context and Desktop read them, not the metadata.
    call: { direction: DIRECTIONS[call.direction ?? "internal"], clientPhone: client },
    description: describe(call, names, regions),
    occurrence: {
      id: call.id,
      seriesId: call.id,
      title: titleOf(call, regions),
      startedAt: new Date(call.start).toISOString(),
      endedAt: call.end === null ? null : new Date(call.end).toISOString(),
    },
    metadata: {
      direction: call.direction,
      outcome: call.outcome,
      disposition: first.row.disposition,
      dialed: call.dialed,
      client,
      placedBy: call.placedBy,
      answeredBy: call.answeredBy,
      rang: call.rang,
      waitMs: call.waitMs,
      talkMs: call.talkMs,
      answeredMs: call.talkMs,
      durationMs: call.end === null ? null : call.end - call.start,
      uniqueid: first.row.uniqueid,
      linkedid: first.row.linkedid,
      accountcode: first.row.accountcode,
      userfield: call.legs.map(({ row }) => row.userfield).find(Boolean) ?? null,
      legs: call.legs.map(legOf),
    },
  }
}

const NONE = { joinedAt: null, leftAt: null, durationMs: null, sessions: null, metadata: {} }

const participantOf = (party: Party, regions: readonly string[], profile: string): SourceParticipant => {
  if (party.internal)
    return {
      ...NONE,
      identityExternalId: `extension:${profile}/${party.number}`,
      email: null,
      displayName: party.name,
      externalId: party.number,
      role: "manager",
    }
  const phone = e164(party.number, regions)
  return {
    ...NONE,
    identityExternalId: phone ? `phone:${phone}` : `number:${party.number.replace(/\s/g, "")}`,
    email: null,
    // What cli-core matches the caller by to the CRM contact or messenger person with the same number.
    phone,
    displayName: party.name,
    externalId: null,
    role: "client",
  }
}

const recordingOf = (found: Recording, durationMs: number | null, where: string) => ({
  position: 0,
  kind: "recording",
  mime: found.mime,
  name: found.name,
  title: null,
  url: null,
  size: found.size,
  width: null,
  height: null,
  duration: durationMs,
  providerRef: { path: found.path, where, mtime_ms: Math.round(found.mtimeMs) },
  localPath: where === "local" ? found.path : null,
  text: null,
  normalizedText: null,
  extraction: null,
  extractor: null,
  extractionError: null,
  contentSha256: null,
  extractedAt: null,
})

/**
 * CDR rows as meetings for cli-core's `pull`: one call is one meeting, its id the call's `linkedid`, with every leg in
 * the metadata. Its people are the outside party and each extension that talked; its attachments are the recordings of
 * its legs, by their paths. A file is never copied, changed or deleted.
 */
/** The CDR rows a sync read, each with the call it is part of, and when the first of those calls began. */
export interface ReadRows {
  callOfRow: ReadonlyMap<string, string>
  since: number | null
}

export interface CallSource extends MeetingSource {
  read(): ReadRows
}

export const callSource = (rows: CdrRows, options: CallSourceOptions & { where: string }): CallSource => {
  const seen = new Map<string, PhoneCall>()
  let names = new Map<string, string>()
  const namedCalls = new Map<string, ReadonlyMap<string, string>>()
  /**
   * A resync may read a call without the call that named one of its extensions; the name it was saved with stays,
   * below every name this run found.
   */
  const namesOf = async (call: PhoneCall): Promise<ReadonlyMap<string, string>> => {
    if (!options.storedNames || staffOf(call).every((number) => names.has(number))) return names
    return new Map([...(await options.storedNames(call.id)), ...names])
  }
  return {
    read: () => {
      const calls = [...seen.values()]
      return {
        callOfRow: new Map(calls.flatMap(({ id, legs }) => legs.map(({ row }) => [row.id, id] as const))),
        since: calls.length
          ? calls.reduce((least, call) => Math.min(least, call.start), Number.POSITIVE_INFINITY)
          : null,
      }
    },
    provider: PROVIDER_NAME,
    name: "Asterisk",
    overlapMs: OVERLAP_MS,
    meetings: async (since) => {
      const from = Date.parse(since)
      // A window that starts between two legs would save the call as its tail, over the whole call stored before.
      const read = await rows.rows(from - OVERLAP_MS)
      if (read.skipped > 0) options.skipped?.(read.skipped)
      const calls = callsOf(read.rows, options.extension).filter(({ legs }) =>
        legs.some(({ row }) => row.start >= from),
      )
      // Unreadable names are told by the setup check and session start, never by a sync, which runs from cron too.
      const directory = (await rows.names?.()) ?? []
      // Later wins: the caller ID, then the PBX's own names, then the owner's. Every sync lays them again, so a name
      // stays though the extension placed no call in the window read.
      names = new Map([
        ...extensionNames(calls.flatMap(({ legs }) => legs)),
        ...directory,
        ...(options.extensionNames ?? []),
      ])
      for (const call of calls) seen.set(call.id, call)
      const unsure = ambiguous(calls, options.phoneRegions)
      if (unsure > 0) options.ambiguous?.(unsure)
      const meetings: SourceMeeting[] = []
      for (const call of calls) {
        const named = await namesOf(call)
        namedCalls.set(call.id, named)
        meetings.push(meetingOf(call, options.phoneRegions, named))
      }
      return meetings
    },
    participants: async (id) => {
      const call = seen.get(id)
      if (!call) return null
      const employees = staffOf(call)
      const staff = employees.map((number) =>
        participantOf(
          { number, internal: true, name: (namedCalls.get(id) ?? names).get(number) ?? null },
          options.phoneRegions,
          options.profile,
        ),
      )
      const client =
        call.client && isDialable(call.client.number)
          ? [participantOf(call.client, options.phoneRegions, options.profile)]
          : []
      return call.direction === "outgoing" ? [...staff, ...client] : [...client, ...staff]
    },
    transcript: async () => null,
    chat: async () => null,
    summary: async () => null,
    files: async (id): Promise<NonNullable<MeetingSave["attachments"]> | null> => {
      const call = seen.get(id)
      if (!call || !options.recording) return null
      const found = new Map<string, Recording>()
      for (const { row } of call.legs) {
        const recording = await options.recording(row)
        if (recording && !found.has(recording.path)) found.set(recording.path, recording)
      }
      const attachments = [...found.values()].map((recording, position) => ({
        ...recordingOf(recording, call.talkMs, options.where),
        position,
      }))
      return attachments.length ? attachments : null
    },
  }
}

/** The extension that placed the call, if one did, and every extension that picked it up. */
const staffOf = (call: PhoneCall) => [...new Set([...(call.placedBy ? [call.placedBy] : []), ...call.answeredBy])]

/**
 * Marks deleted the meetings 0.3.0 and older kept per CDR row, `<uniqueid>#<sequence>`, for the rows this sync read
 * into whole calls. An older call stays as it was until a sync reads its rows again, so none goes missing. A row
 * without a uniqueid or linkedid is its own call under the same id, and a call that was not saved replaces nothing.
 */
export const retireRowMeetings = async (
  store: MeetingStore,
  accountId: number,
  { callOfRow, since }: ReadRows,
  now: number,
): Promise<number> => {
  if (since === null) return 0
  const stored = await store.meetings({ accountId, since })
  const saved = new Set(stored.map(({ externalId }) => externalId))
  const old = stored.filter(({ externalId }) => {
    const call = callOfRow.get(externalId)
    return call !== undefined && call !== externalId && saved.has(call)
  })
  for (const { id, createdAt, updatedAt, meetingSeriesId, eventId, ...meeting } of old)
    await store.saveMeeting({ meeting: { ...meeting, deletedAt: now }, now })
  return old.length
}
