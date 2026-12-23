import { createHash } from "node:crypto"
import type {
  MeetingDetails,
  MeetingMediaDescriptor,
  MeetingRecognitionSegment,
  MeetingTranscriptionSource,
  Pcm,
  TimedText,
} from "@wirecat/cli-core"
import type { RecordingSide } from "./source.js"

export type Recognize = (pcm: Pcm) => Promise<TimedText[]>

export interface Recognition {
  engine: string
  model: string
  version?: string
}

const durationMsOf = (channels: readonly Pcm[]) =>
  Math.floor(channels.reduce((longest, { samples, rate }) => Math.max(longest, (samples.length / rate) * 1000), 0))

/**
 * A mono recording, what MixMonitor writes by default, is one track with no speaker. Two separate channels are kept
 * apart and named by `speakers` when the owner set which side is on which channel; otherwise by their number, since
 * which side Asterisk put on which channel depends on the dialplan and no role is guessed.
 */
export const dialogue = (
  channels: readonly TimedText[][],
  durationMs: number,
  speakers: readonly string[] | null = null,
): MeetingRecognitionSegment[] =>
  channels
    .flatMap((pieces, channel) =>
      pieces.map(({ start, end, text }) => ({
        startMs: Math.floor(start * 1000),
        endMs: Math.min(durationMs, Math.ceil(end * 1000)),
        text,
        ...(channels.length > 1 ? { speaker: speakers?.[channel] ?? `Channel ${channel + 1}` } : {}),
      })),
    )
    .filter(({ startMs, endMs, text }) => endMs > startMs && text.trim())
    .sort((a, b) => a.startMs - b.startMs)

/** cli-core keeps a speaker's name to 200 characters on one line. */
const LONGEST_SPEAKER = 200

const named = (...parts: (string | null | undefined)[]) =>
  parts
    .filter(Boolean)
    .join(" ")
    .replace(/[\0\r\n]+/g, " ")
    .trim()
    .slice(0, LONGEST_SPEAKER)

/**
 * The names for each channel of a stereo call: the caller by name and number, the employees by extension and name,
 * as the call record knows them. An internal call has no caller, so it keeps the channel numbers.
 */
export const speakersOf = (details: MeetingDetails, sides: readonly RecordingSide[] | null): string[] | null => {
  if (!sides) return null
  const client = details.participants.find(({ role }) => role === "client")
  const number = (details.meeting.metadata as { client?: unknown } | null)?.client
  const caller = named(client?.displayName, typeof number === "string" ? number : null)
  const employee = named(
    details.participants
      .filter(({ role }) => role === "manager")
      .map(({ externalId, displayName }) => named(externalId, displayName))
      .filter(Boolean)
      .join(", "),
  )
  if (!caller || !employee || caller === employee) return null
  return sides.map((side) => (side === "caller" ? caller : employee))
}

export interface HeardRecording {
  hash: string
  size: number
  channels: readonly Pcm[]
}

/**
 * One recorded call for cli-core's `transcribeMeeting`; the content hash keeps an unchanged file from a second run. A
 * transferred call has a recording per leg: one transcript holds them all, each after the one before.
 */
export const callTranscriptionSource = (
  recordings: readonly [HeardRecording, ...HeardRecording[]],
  {
    format,
    recognize,
    recognition,
    speakers = null,
  }: { format: string; recognize: Recognize; recognition: Recognition; speakers?: readonly string[] | null },
): MeetingTranscriptionSource => {
  const [first] = recordings
  const hash =
    recordings.length === 1
      ? first.hash
      : createHash("sha256")
          .update(recordings.map((one) => one.hash).join("\n"))
          .digest("hex")
  const media: MeetingMediaDescriptor = {
    id: hash.slice(0, 32),
    contentHash: hash,
    size: recordings.reduce((sum, { size }) => sum + size, 0),
    durationMs: recordings.reduce((sum, { channels }) => sum + durationMsOf(channels), 0),
    format,
    sampleRate: first.channels[0]?.rate ?? 8000,
    channels: recordings.reduce((most, { channels }) => Math.max(most, channels.length), 0),
    recognition: { ...recognition, timing: "recognition-segments" },
  }
  return {
    describe: async () => media,
    async *segments() {
      let offset = 0
      for (const { channels } of recordings) {
        const pieces: TimedText[][] = []
        for (const channel of channels) pieces.push(await recognize(channel))
        const durationMs = durationMsOf(channels)
        for (const line of dialogue(pieces, durationMs, speakers))
          yield { ...line, startMs: line.startMs + offset, endMs: line.endMs + offset }
        offset += durationMs
      }
    },
  }
}
