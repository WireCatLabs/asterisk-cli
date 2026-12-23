import { createHash } from "node:crypto"
import { createWriteStream } from "node:fs"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { extname, join } from "node:path"
import { Readable, Writable } from "node:stream"
import { pipeline } from "node:stream/promises"
import { isCliError } from "@wirecat/cli-base"
import type { QueryAst } from "@wirecat/cli-base/query"
import {
  type MeetingAttachment as Attachment,
  formatMeetingReference,
  type MeetingStore,
  type MeetingTranscriptReceiptStore,
  type Pcm,
  type RunBudget,
  type TranscriptionEngine,
  type TranscriptionRun,
  transcribeMeeting,
} from "@wirecat/cli-core"
import {
  callTranscriptionSource,
  type HeardRecording,
  type Recognition,
  type Recognize,
  speakersOf,
} from "./call-transcription.js"
import type { FileAccess } from "./files.js"
import type { RecordingSide } from "./source.js"

export interface TranscribeOptions {
  /** Which stored calls, in `meetings list`'s query language. */
  query: QueryAst
  limit: number
  /** Calls that already have a transcript are transcribed again too. */
  replace?: boolean
  now?: () => number
  progress?: (line: string) => void
  /** Checked before each call: once it aborts, the run stops after the call it is on and keeps what it did. */
  signal?: AbortSignal
  /** Asked before each call: it says no once the next call would not end before the run's deadline. */
  budget?: Pick<RunBudget, "take">
}

export interface TranscribeReport {
  transcribed: number
  audio_ms: number
  failed: FailedCall[]
  remaining: number
  /**
   * True when the run stopped early: on its signal, or on a cause that refuses every call (a refused key, no credit,
   * the service out of reach), listed last in `failed`.
   */
  stopped: boolean
}

export interface FailedCall {
  meeting: number
  ref: string
  reason: string
  message: string
  /** Who heard the audio: `the local model gigaam-v3`, `api.openai.com (gpt-transcribe)`. */
  engine: string
  /** The exact command that fixes the cause or runs the call again, when there is one. */
  fix: string | null
}

export interface TranscribePorts {
  store: MeetingStore & MeetingTranscriptReceiptStore
  accountId: number
  files: () => Promise<FileAccess>
  /** The channels of a recording on this computer, read by its path. */
  decode: (path: string) => Promise<Pcm[]>
  recognize: Recognize
  recognition: Recognition
  engine: Pick<TranscriptionEngine, "label" | "failure">
  /** This run's hold on the profile, which remembers what failed and puts it last in the queue. */
  run: Pick<TranscriptionRun, "queue" | "failed" | "transcribed">
  /** Which side is on which channel of a stereo recording, when the owner set `recordings_channels`. */
  sides?: readonly RecordingSide[] | null
}

/** Every recording of the call, in the order of its legs: a transferred call may have one per leg. */
const recordingsOf = (attachments: readonly Attachment[]) =>
  attachments.flatMap(({ kind, name, providerRef }) => {
    const path = (providerRef as { path?: unknown } | null)?.path
    return kind === "recording" && typeof path === "string" ? [{ path, name: name ?? path }] : []
  })

interface LocalRecording {
  path: string
  hash: string
  size: number
  dispose(): Promise<void>
}

/**
 * The recording as a file on this computer, hashed as it is read. A file on the server is streamed to a private
 * temporary file, so a recording of any size is never held in memory; it is deleted once the call is done.
 */
const localRecording = async (files: FileAccess, path: string): Promise<LocalRecording> => {
  const hash = createHash("sha256")
  let size = 0
  const counted = async function* () {
    for await (const piece of files.stream(path)) {
      hash.update(piece)
      size += piece.byteLength
      yield piece
    }
  }
  if (files.where === "local") {
    await pipeline(Readable.from(counted()), new Writable({ write: (_piece, _encoding, done) => done() }))
    return { path, hash: hash.digest("hex"), size, dispose: async () => {} }
  }
  // No caller's number in the temporary name; the extension stays, since ffmpeg reads a raw GSM or SLN file by it.
  const folder = await mkdtemp(join(tmpdir(), "pbx-recording-"))
  const copy = join(folder, `call${extname(path).toLowerCase()}`)
  const dispose = () => rm(folder, { recursive: true, force: true })
  try {
    await pipeline(Readable.from(counted()), createWriteStream(copy, { flags: "wx", mode: 0o600 }))
  } catch (error) {
    await dispose()
    throw error
  }
  return { path: copy, hash: hash.digest("hex"), size, dispose }
}

/**
 * Calls the query names that have a recording and no transcript yet, newest first, those that failed before last; one
 * that fails is reported.
 */
export const transcribeCalls = async (
  ports: TranscribePorts,
  options: TranscribeOptions,
): Promise<TranscribeReport> => {
  const { store, accountId } = ports
  const calls = (await store.meetings({ accountId, query: options.query })).sort(
    (a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0),
  )
  const report: TranscribeReport = { transcribed: 0, audio_ms: 0, failed: [], remaining: 0, stopped: false }
  const failed = (meeting: number, reason: string, message: string, fix: string | null = null): FailedCall => ({
    meeting,
    ref: formatMeetingReference({ type: "meeting", accountId, meetingId: meeting }),
    reason,
    message,
    engine: ports.engine.label,
    fix,
  })
  const waiting = []
  for (const call of calls) {
    const details = await store.meeting(call.id)
    if (!details || (!options.replace && details.transcripts.length > 0)) continue
    const recordings = recordingsOf(details.attachments)
    if (recordings.length)
      waiting.push({
        externalId: call.externalId,
        call,
        recordings,
        speakers: speakersOf(details, ports.sides ?? null),
      })
    else report.failed.push(failed(call.id, "recording.missing", "the call has no recording"))
  }
  const pending = ports.run.queue(waiting)
  const shown = Math.min(pending.length, options.limit)
  for (const [index, { call, recordings, speakers }] of pending.entries()) {
    const spent = index >= options.limit
    if (spent || options.signal?.aborted || options.budget?.take()) {
      report.remaining = pending.length - index
      report.stopped = !spent
      break
    }
    try {
      const heard: HeardRecording[] = []
      for (const { path } of recordings) {
        const local = await localRecording(await ports.files(), path)
        try {
          heard.push({ hash: local.hash, size: local.size, channels: await ports.decode(local.path) })
        } finally {
          await local.dispose()
        }
      }
      const source = callTranscriptionSource(heard as [HeardRecording, ...HeardRecording[]], {
        format: recordings[0]?.name.split(".").pop()?.toLowerCase() ?? "audio",
        recognize: ports.recognize,
        recognition: ports.recognition,
        speakers,
      })
      await transcribeMeeting(
        source,
        store,
        { accountId, externalId: call.externalId, now: (options.now ?? Date.now)() },
        { apply: true },
      )
      ports.run.transcribed(call.externalId)
      report.transcribed++
      report.audio_ms += call.durationMs ?? 0
      options.progress?.(`${index + 1}/${shown} meeting ${call.id} transcribed`)
    } catch (error) {
      // The run's deadline stops a read or a recognition halfway, whatever error that throws; the calls finished
      // so far are the answer, not a failure.
      if (options.signal?.aborted) {
        report.remaining = pending.length - index
        report.stopped = true
        break
      }
      if (isCliError(error) && error.code === "cancelled") throw error
      const known = ports.engine.failure(error, `meetings transcribe id:${call.id}`)
      const reason = known?.reason ?? (isCliError(error) ? String(error.details.reason ?? error.code) : "unexpected")
      const message = known?.message ?? (isCliError(error) ? error.message : "the call could not be transcribed")
      report.failed.push(failed(call.id, reason, message, known?.fix ?? null))
      options.progress?.(`${index + 1}/${shown} meeting ${call.id} failed: ${reason}`)
      // The same cause would refuse every call after it, each after its own retries.
      if (!known?.stopsRun) ports.run.failed(call.externalId)
      else {
        report.remaining = pending.length - index - 1
        report.stopped = true
        options.progress?.(`stopped: ${message}`)
        break
      }
    }
  }
  return report
}
