import { CliError } from "@wirecat/cli-base"
import { annotate } from "@wirecat/cli-base/commands"
import { defineQuery, fieldsHelp, parseLucene, validateQuery } from "@wirecat/cli-base/query"
import {
  answerEntity,
  type BaseEnvironment,
  baseContext,
  deadlineMargin,
  environmentOf,
  FETCH,
  MEETING_QUERY,
  type MeetingStore,
  type MeetingTranscriptReceiptStore,
  processesElsewhereWhen,
  queryWordsAfterOptions,
  runBudgetOf,
  speechLeavesMachine,
  type TranscriptionSpeech,
} from "@wirecat/cli-core"
import { Command } from "commander"
import * as v from "valibot"
import { configuration } from "../config.js"
import type { FileAccess } from "../files.js"
import { IDENTITY } from "../identity.js"
import { sourceOf } from "../source.js"
import type { TranscribeReport } from "../transcribe-calls.js"
import { DEFAULT_SPEECH_MODEL } from "./models.js"

export type Speech = Partial<TranscriptionSpeech> & Pick<typeof import("@wirecat/cli-core"), "decodeChannelsFile">

/** A test hands in its own speech engine here; the real one needs a model hundreds of MB large. */
export interface SpeechEnvironment extends BaseEnvironment {
  speech?: Speech
}

export interface TranscribeDeps {
  store: () => MeetingStore & MeetingTranscriptReceiptStore
  accountId: () => number
  files: () => Promise<FileAccess>
  env: () => NodeJS.ProcessEnv
  signal: () => AbortSignal | undefined
  progress: (line: string) => void
  write: (report: TranscribeReport, command: Command) => void
}

const count = (name: string) => (text: string) => {
  const value = Number(text)
  if (!Number.isSafeInteger(value) || value < 0) throw new CliError("validation_error", `${name} takes a whole number`)
  return value
}

/** Without a query: every call of at least five seconds; shorter ones are mostly no answer or a hang-up. */
export const DEFAULT_QUERY = "duration_ms>=5000"

/** An MP3, Ogg or FLAC file is read whole for its bundled decoder; WAV, GSM and M4A go to ffmpeg by path. */
export const LARGEST_COMPRESSED = 640 * 1024 * 1024

const GUIDE = "https://github.com/WireCatLabs/cli-core/blob/main/docs/search/query-language.md"

export const callQuery = (text: string) => {
  const context = { command: "meetings transcribe", guide: GUIDE }
  const query = parseLucene(text, { defaultField: "none", ...context })
  validateQuery(query, MEETING_QUERY, context)
  return query
}

const REPORT = v.strictObject({
  transcribed: v.number(),
  audio_ms: v.number(),
  failed: v.array(
    v.strictObject({
      meeting: v.number(),
      ref: v.string(),
      reason: v.string(),
      message: v.string(),
      engine: v.string(),
      fix: v.nullable(v.string()),
    }),
  ),
  remaining: v.number(),
  stopped: v.boolean(),
})

export const transcribeCommand = (deps: TranscribeDeps): Command => {
  const command = queryWordsAfterOptions(
    answerEntity(
      processesElsewhereWhen(
        annotate(new Command("transcribe"), {
          effects: FETCH,
          cooperative: true,
          partial: true,
          query: defineQuery(MEETING_QUERY),
          examples: [
            `${IDENTITY.command} office meetings transcribe --max-meetings 20 --json`,
            `${IDENTITY.command} office meetings transcribe duration_ms>=60000 --json`,
            `${IDENTITY.command} office meetings transcribe id:12 --replace --json`,
          ],
        }),
        speechLeavesMachine(),
      ),
      "call_transcription_report",
      REPORT,
    ),
  )
    .summary("turn call recordings into text, on this computer or a chosen service")
    .description(
      "read each call's recording, never changing it, and recognize the speech with a local speech model; a " +
        "profile with transcribe_engine openai sends the audio to that service instead, and the run says so first",
    )
    .argument("[query...]", `field:value terms that pick the calls (default ${DEFAULT_QUERY}) — the fields are below`)
    .addHelpText(
      "after",
      `\nThe calls the query names that have a recording and no transcript yet, newest first and those that failed before last, at most ` +
        `--max-meetings of them; without a query, ${DEFAULT_QUERY}. A call with a transcript is not heard again ` +
        `without --replace. WAV, GSM and M4A recordings need ffmpeg. A recording longer than one hour, or an ` +
        `MP3, Ogg or FLAC file larger than ${LARGEST_COMPRESSED / 1024 / 1024} MB, is not transcribed. A call that ` +
        `fails is listed with what to do, and the rest go on; a refused key, no credit left or a service out of ` +
        `reach stops the run. So does a run near its time limit (--timeout): it keeps every transcript it ` +
        `finished.\n\n${fieldsHelp(MEETING_QUERY, GUIDE)}`,
    )
    .option("--replace", "transcribe calls that already have a transcript too, replacing it")
    .option("--max-meetings <n>", "at most this many calls transcribed, newest first", count("--max-meetings"), 20)
    .option("--model <model>", "local speech model, when the profile transcribes locally", DEFAULT_SPEECH_MODEL)
  return command.action(async function (this: Command, words: string[], opts: Record<string, unknown>) {
    const { replace, maxMeetings: limit, model } = opts as { replace?: boolean; maxMeetings: number; model: string }
    const context = baseContext(this, configuration.resolveSettings)
    const query = callQuery(words.join(" ").trim() || DEFAULT_QUERY)
    const env = deps.env()
    const environment = environmentOf<SpeechEnvironment>(this)
    const given = environment.speech
    const core = await import("@wirecat/cli-core")
    const speech = given ?? core
    // At the deadline itself nothing is printed, so the run ends early enough to answer with the calls it finished.
    const deadline = environment.deadline?.()
    const cut = deadline
      ? AbortSignal.timeout(Math.max(0, deadline.endsAt - deadlineMargin(deadline) - Date.now()))
      : undefined
    const outer = deps.signal()
    const signal = cut && outer ? AbortSignal.any([outer, cut]) : (cut ?? outer)
    // The profile's own section, never the shared defaults; what it leaves unset comes from wcat's speech setting.
    const engine = await core.transcriptionEngine({
      app: IDENTITY,
      profile: context.settings.profile,
      env,
      keyring: context.keyring,
      configured: context.settings.configured,
      model,
      notify: deps.progress,
      offline: context.settings.offline === true,
      signal,
      speech: given,
    })
    const { transcribeCalls } = await import("../transcribe-calls.js")
    const sides = sourceOf(context.settings).recordingSides
    // Unbounded: run() already stops this cooperative command at its deadline by its signal, and it answers with what
    // it finished; the run's own deadline would throw that answer away instead.
    const run = await core.transcriptionRun({
      app: IDENTITY,
      profile: context.settings.profile,
      env,
      ...(signal ? { signal } : {}),
    })
    const report = await context
      .run(
        () =>
          transcribeCalls(
            {
              store: deps.store(),
              accountId: deps.accountId(),
              files: deps.files,
              decode: async (path) =>
                (await speech.decodeChannelsFile(path, { maxBytes: LARGEST_COMPRESSED })).channels,
              recognize: (pcm) => engine.recognize(pcm),
              recognition: engine.recognition,
              engine,
              run,
              sides,
            },
            {
              query,
              limit,
              ...(replace ? { replace } : {}),
              progress: deps.progress,
              ...(signal ? { signal } : {}),
              budget: runBudgetOf(this),
            },
          ),
        { unbounded: true },
      )
      .finally(run.end)
    deps.write(report, this)
  })
}
