import { join } from "node:path"
import { resolvePaths } from "@wirecat/cli-base"
import {
  appDoctorCommand,
  appMcpCommand,
  appUpdate,
  commandsCommand,
  configCommand,
  createProgram as createSharedProgram,
  type FirstScreen,
  outputFor,
  type ProgramDefinition,
  type ProgramOptions,
  type RunOptions,
  run as runShared,
  runsCommand,
  setupCommand,
  skillCommand,
  TRANSCRIBE_SETTINGS,
  upgradeCommand,
} from "@wirecat/cli-core"
import type { Command } from "commander"
import { accountCommand } from "./commands/account.js"
import { meetingsMount } from "./commands/meetings.js"
import { modelsCommand } from "./commands/models.js"
import { sessionCommand } from "./commands/session.js"
import { configuration } from "./config.js"
import { readyToRead } from "./context.js"
import { IDENTITY, PACKAGE, SKILL } from "./identity.js"
import { setup } from "./setup.js"

const update = appUpdate({
  packageName: PACKAGE,
  command: IDENTITY.command,
  version: IDENTITY.version,
  entry: import.meta.url,
  statePath: (env) =>
    join(resolvePaths({ appName: IDENTITY.appName, prefix: IDENTITY.envPrefix, env }).state, "update-check.json"),
  // biome-ignore lint/plugin/no-own-settings: the update check runs before any command exists to give baseContext
  enabled: (env) => configuration.resolveSettings({}, { env, needsProfile: false }).updateCheck,
  offVariables: [`${IDENTITY.envPrefix}_NO_UPDATE_CHECK`],
})

const mcpCommand = () =>
  appMcpCommand(IDENTITY, configuration, {
    name: "Asterisk",
    untrusted: [
      "call transcripts",
      "caller names from caller ID",
      "phone numbers",
      "recording file names",
      "CDR user fields",
    ],
    permissionExample: "meetings.sync=deny",
    skill: SKILL,
    signedIn: (profile, env, keyring) => readyToRead(profile, env, keyring),
  })

const FIRST_SCREEN: FirstScreen = {
  pitch:
    "Asterisk PBX calls in a local store: transcribe the recordings, then count, search and mark the calls offline.",
  can: [
    { command: "meetings sync", does: "import the call records and link their recordings" },
    { command: "meetings transcribe", does: "turn new recordings into text, on this computer by default" },
    { command: "stats calls show --since-time 7d", does: "the week's calls: missed, answered, per employee" },
    { command: 'search meetings "refund"', does: "the calls where those words were said" },
    { command: 'tags add complaint --matching "refund"', does: "mark every call the search finds" },
    { command: "mcp serve", does: "the calls for an agent, within the profile's permissions" },
  ],
  start: `${IDENTITY.command} office setup`,
}

export const definition = (): ProgramDefinition => {
  const meetings = meetingsMount()
  return {
    app: IDENTITY,
    // The whole object: cli-core refuses a command by its key only when it gets the permission table too.
    configuration,
    firstScreen: FIRST_SCREEN,
    configure: meetings.configure,
    prepare: meetings.prepare,
    commands: () => [
      commandsCommand(IDENTITY),
      sessionCommand(),
      accountCommand(),
      ...meetings.commands(),
      modelsCommand(),
      appDoctorCommand(IDENTITY, configuration, { packageName: PACKAGE }),
      skillCommand(IDENTITY, SKILL),
      mcpCommand(),
      upgradeCommand(IDENTITY, PACKAGE, (command) => ({
        ...outputFor(command),
        installer: () => update.installer({}),
        latest: () => update.latest({}),
        install: (argv) => update.runUpdate(argv, {}),
      })),
      // Where a profile's calls go and which key pays is the owner's choice, never an agent's.
      configCommand(IDENTITY, configuration, { ownerOnly: { settings: [...TRANSCRIBE_SETTINGS] } }),
      setupCommand(setup),
      runsCommand(IDENTITY),
    ],
  }
}

export const createProgram = (options?: ProgramOptions): Command => createSharedProgram(definition(), options)

export const run = (argv: string[], options?: RunOptions): Promise<number> => runShared(argv, definition(), options)
