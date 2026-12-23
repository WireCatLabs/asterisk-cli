import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { MessageStore } from "@wirecat/cli-core"
import { meetingTranscriptStoreContract } from "@wirecat/cli-core/testing"
import { afterEach, describe, it } from "vitest"
import { openAsteriskStore, PROVIDER } from "./store.js"

const stores: MessageStore[] = []
afterEach(async () => {
  for (const store of stores.splice(0)) await store.close()
})

describe("transcripts appended to asterisk's store", () => {
  for (const { name, run } of meetingTranscriptStoreContract(async () => {
    const path = join(mkdtempSync(join(tmpdir(), "asterisk-transcripts-")), "wirecat.db")
    const store = await openAsteriskStore({ ...process.env, MESSAGING_STORE: path })
    stores.push(store)
    // The cases append to account 1 and keep a second account's meetings beside it.
    for (const account of ["first", "second"])
      await store.accounts.saveAccount({ provider: PROVIDER.name, account }, { name: null })
    return store.meetings
  }))
    it(name, run)
})
