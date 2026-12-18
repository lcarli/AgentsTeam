# Installation and diagnostics

[AgentsTeam](../README.md) / [Validation](validation.md)

Use synthetic data, a disposable directory and an authorized client. No
cloud account, database or project configuration is needed to run the
[local replay](demo.md). A live Copilot conversation needs model access
and may be billed.

## Install

AgentsTeam is packaged in the [Agent Plugins](https://agent-plugins.org) 1.0
layout. [plugin.json](../plugin.json) describes the plugin, and
[.github/plugin/marketplace.json](../.github/plugin/marketplace.json) makes this
repository a marketplace that lists it.

| Path | Contents |
|---|---|
| [com.github.copilot/agents](../com.github.copilot/agents) | The 54 profiles, one flat folder (Copilot does not scan subfolders). |
| [skills](../skills) | The 73 skills, one folder each. |
| [mcp.json](../mcp.json) | Remote, documentation-only MCP sources for Microsoft Learn and AWS Knowledge. |
| [com.github.copilot/hooks/hooks.json](../com.github.copilot/hooks/hooks.json) | Hooks that run [contract.cjs](../scripts/contract.cjs), [board.cjs](../scripts/board.cjs) and [memory.cjs](../scripts/memory.cjs). |
| [scripts/handoff.cjs](../scripts/handoff.cjs) | Publishes and checks session attachments from the existing subagent stop command. |
| [AGENTS.md](../AGENTS.md) | The shared contract that the hook supplies. |
| [avatars](../avatars), [brand](../brand) | Agent portraits, logo, browser icon and fonts embedded in the board. |

Requirements: Node.js on `PATH` for the hooks. Without it, AgentsTeam agents
lack the contract and stop, as their profiles require. Current documentation
lookups also require a client that supports remote MCP servers and public
internet access.

### Copilot CLI

```shell
copilot plugin marketplace add lcarli/AgentsTeam
copilot plugin install agentsteam@agentsteam
copilot plugin list
```

In the synthetic project, start a **new** session:

```shell
copilot --agent agentsteam:helena
```

Plugin agents are named `agentsteam:<id>`. Start the session with Helena as
shown: the hook reads the selected agent when the session starts, so switching
to Helena later with `/agent` leaves her without the contract. Update with
`copilot plugin update agentsteam@agentsteam`; remove with
`copilot plugin uninstall agentsteam@agentsteam`.

### VS Code

With the **Copilot** harness, run **Chat: Install Plugin from Source** and enter
`https://github.com/lcarli/AgentsTeam`, or open
`vscode://chat-plugin/install?source=lcarli%2FAgentsTeam&plugin=agentsteam`.
Then start a new session and choose **Helena** in the agent picker, or run
`code chat -m helena "<prompt>"`. Agent plugins (`chat.plugins.enabled`) and
hooks (`chat.useHooks`) must stay enabled. Register the plugin in VS Code
itself: a plugin that the Copilot CLI loaded live from a clone did not appear in
VS Code. The recorded VS Code test registered a clone with
`chat.pluginLocations` (below); installing from GitHub was not tested.

If Restricted Mode or an organizational policy disables Copilot, record the
block. Do not grant trust just to run a test. Picker visibility proves neither
the loaded revision nor a successful handoff.

### Working on AgentsTeam itself

Opening this repository no longer loads the
team, because the profiles are not under `.github/agents`. For the Copilot CLI,
add your clone as a marketplace and install from it:

```shell
copilot plugin marketplace add <path to clone>
copilot plugin install agentsteam@agentsteam
```

The CLI then loads the plugin live from the clone without copying it, so edits
take effect in the next session. Inside this repository, the hook skips the
contract because the root `AGENTS.md` already supplies it.

For VS Code, add the clone to the user settings:

```json
"chat.pluginLocations": { "<path to clone>": true }
```

VS Code 1.150 copies the plugin (on Windows, into
`%APPDATA%\Code\agentPlugins`) and runs the hooks from that copy. It copies
again only when the modification time of the clone's root folder has changed,
and only when VS Code starts. Editing files in subfolders does not change that
time. After an edit, create and delete a file in the clone's root, then restart
VS Code; an open window kept the old copy.

### Check the effective installation

From a **reviewed checkout**, not from the project being tested:

```shell
node --version
node scripts/doctor.cjs
node scripts/doctor.cjs "<path to the installed plugin root>"
```

Use the folder containing `plugin.json`. For a live marketplace checkout
use the enabled entry's `rootPath` in `copilot plugin list --json`. A
copied installation can omit the path. For VS Code use the specific
synchronized copy identified by the hook. Do not infer the active copy
from the newest folder. If the client does not identify it, record that
gap. The first check inspects the checkout; the second compares
the supplied package to it byte for byte. The [diagnostic](../scripts/doctor.cjs)
reads the supplied directory as data, not code. It neither installs anything
nor starts a client, MCP server or model.

Expect exit 0, `errors: []`, identical versions and `runtimeSha256`. Node 22
is the CI baseline. Counts describe the reference catalog (54 profiles, 73
skills, 10 hook events). The digest covers file names and bytes in the
runtime folders plus the manifest, MCP declarations, shared contract and
third-party notices, not Git metadata, tests or guides. It identifies a copy,
not the trustworthiness of the checkout or what an agent received.

| Symptom | Next check |
|---|---|
| `node` not found | Make Node available to the client as well as the terminal. Restart it. |
| Missing or different files | Check out the intended revision, update via the same installation method and compare again. A matching version alone is insufficient. |
| Helena missing or a different agent responds | Check the selected client, source and `subagent.selected` event. Use a separate test profile/home to rule out colliding names. |
| Missing or conflicting contract | Check both startup hooks. A project `AGENTS.md` suppresses injection only with the complete matching contract (BOM and line endings normalized). A mention or fragment is not enough. Resolve incompatible copies with the project owner; never replace local rules automatically. |
| No board | Check [settings](configuration.md) and [ATLAS](atlas.md). A successful diagnostic does not demonstrate that hooks ran. |

Confirm a real handoff separately in a new synthetic conversation using
[the client scenarios](validation.md#before-you-start). Check the actual
recipient, contract, result and any denial, not just a successful process exit.

### Project preferences

An optional versioned `.agentsteam/config.json` can set language, board and
memory hooks, project standards, the optional critique policy and a ceiling
on concurrent WOs. Without a file nothing changes. See [configuration](configuration.md)
and the [schema](../scripts/config.schema.json). Do not put secrets or commands here.

### Official documentation sources

The plugin configures two read-only sources: [Microsoft Learn MCP](https://learn.microsoft.com/en-us/training/support/mcp)
and [AWS Knowledge MCP](https://awslabs.github.io/mcp/servers/aws-knowledge-mcp-server).
They provide current official technical documentation and do not require
credentials; the AWS service is rate-limited. The profile tool lists connect
these sources only to the Azure and AWS architects, cloud/security architecture
reviewers, and Matheus, the source researcher. The plugin's MCP configuration
contains no cloud account, resource-management, deployment, or credential
tools.

MCP support and tool availability vary by client. Profile tool lists express
the intended agent scope; they are not a security boundary. Leads delegate
using their own roster and the agents the client offers. Specialists check
their own tools; users need not supply plugin profile paths. If a source is missing,
agents must mark the claim unverified or route a research dependency through
the team hierarchy. Queries are sent to external documentation services, so use
generic service and feature terms rather than customer data, project secrets,
or other confidential context.

For example, a landing page that needs current product facts starts with
source research through Sofia and Matheus, unless adequate evidence is already
available. Rafael passes the facts and citations to Bruno. Julia builds and
checks the page locally; Pedro independently tests the rendered result. Julia
does not need Pedro's browser or Matheus's documentation tools. Missing
required facts block dependent work; a missing required browser test blocks
acceptance. A cloud architect who can consult the source directly needs no
separate researcher.
