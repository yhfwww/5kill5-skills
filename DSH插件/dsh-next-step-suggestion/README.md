# dsh-next-step-suggestion

English | [中文](README.zh.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**Codex-style ghost next-step prompt suggestions for DeepSeek Harness Web.**<br />
When an agent finishes a turn in the active conversation, an empty composer previews one concise, directly sendable follow-up instruction. Press **`Tab`** to accept it as an editable draft, then submit whenever you are ready.

<p align="center">
  <img src="docs/preview.png" width="580" alt="Next-step suggestion preview: ghost prompt before Tab and editable draft after Tab">
</p>

## Features

- **Restrained, exact trigger conditions** — Appears only in the foreground conversation after a normal turn completion (`turn/end` with `reason.kind === 'completed'`) while the composer is editable, Plan Mode is inactive, text/quotes/reference chips/attachments are empty, and no `/` or `@` completion menu or composer takeover is open. Streaming, tool execution, permission prompts, `ask_user_question` waits, disabled/read-only composers, cancellations, and errors are skipped.
- **Two-step safe acceptance (keyboard, click and touch)** — The gray ghost preview is rendered separately from the Lexical editor value. Press **`Tab`** while the editor holds focus — or click/tap the **`Tab`** badge directly — to convert the preview into an editable draft with the caret at the end; it never auto-submits.
- **Single-shot, bounded background generation** — Dispatches at most one tool-free `ctx.llm` call per `(sessionId, turn)` using only recent human/assistant text and tool-call counts. Full transcripts, system prompts, reasoning traces, and raw tool outputs are never sent, and nothing is written to the session log.
- **Non-destructive visibility & multi-session isolation** — Suggestions are isolated per `sessionId`: switching to another session hides the previous session's preview (never leaking across sessions), while returning restores any cached suggestion or backfills a turn that just completed in the background (cold historical sessions are skipped). Typing, IME composition, pasting, or adding quotes/attachments only hides the preview; once the composer is empty again the same suggestion reappears without another model request. Only starting a new turn clears it.

## Installation

> A prebuilt tarball ships at `DSH插件/dist/dsh-next-step-suggestion-0.3.1.tgz`; step-by-step install steps, success criteria and troubleshooting are in [docs/INSTALL.md](docs/INSTALL.md) (Chinese).

### Web UI

1. Open **Plugins** in the left sidebar.
2. Click **Add plugin**, enter `dsh-next-step-suggestion`, and install.
3. Toggle **Next-step suggestion** on or off at any time — disabling unmounts the overlay slot, removes plugin styles, and stops all background generation requests immediately.

Refresh the page once (F5) after installing: a client bundle is loaded during page boot.

### CLI

```sh
# Install into a profile (<profile> — check $env:DSH_PROFILE; it is "desktop" on this machine)
dsh plugin --profile <profile> add dsh-next-step-suggestion

# Enable or disable at any time (hot-reloads with HMR)
dsh plugin --profile <profile> enable dsh-next-step-suggestion
dsh plugin --profile <profile> disable dsh-next-step-suggestion

# Remove the bundle
dsh plugin --profile <profile> remove dsh-next-step-suggestion
```

### From this checkout

`DSH插件/dsh-next-step-suggestion` is a complete bundle directory. Ask the agent to install it by path:

> Use `plugin_manager` `install_bundle` with this directory: `<absolute path to DSH插件/dsh-next-step-suggestion>`

The manifest declares `engines.dsh` (`>=0.2.2-rc.1 <0.3.0-0`); DSH refuses the bundle outside that range instead of activating it half-configured.

## Keyboard & Interaction Matrix

| Context | Action | Result |
| --- | --- | --- |
| Preview visible + composer focused + no popup open | `Tab` / `→` (`ArrowRight`) | Accepts suggestion into editable draft, moves caret to end, does **not** send |
| Preview visible + no popup open (mouse or touch) | Click / tap `Tab` badge | Accepts suggestion into editable draft, focuses composer, does **not** send |
| Preview visible + focus outside composer | `Tab` | Preserves native browser focus traversal |
| `/` or `@` menu / command popup open, or `Shift+Tab` | `Tab` | Preview hides and yields completely to built-in composer menus |
| User types, pastes, adds quotes/attachments, or accepts then clears back to empty | Any edit | Preview only hides; the same suggestion reappears when the composer becomes empty again, without regenerating |

## Configuration

Configure directly in **Plugins → Next-step suggestion** (select whether to follow the active session's model or pin a dedicated lightweight provider/model, plus collapsible advanced limits), or set optional fields under the `next-step-suggestion` entry in `cordis.patch.yml`:

```yaml
- insert:
    - id: next-step-suggestion
      name: 'dsh-next-step-suggestion'
      config:
        maxInputBytes: 6000
        maxOutputTokens: 4096
        timeoutMs: 30000
        # Optional explicit route override (defaults to the active session's model):
        # provider: deepseek
        # model: deepseek-flash
```

| Field | Default | Description |
| --- | --- | --- |
| `maxInputBytes` | `6000` | Maximum UTF-8 bytes of recent turn summary sent to the auxiliary model call. |
| `maxOutputTokens` | `4096` | Output token ceiling (accommodates thinking models whose non-disableable reasoning tokens share `maxTokens`). |
| `timeoutMs` | `30000` | End-to-end deadline in milliseconds for one background suggestion call (max `300000`). |
| `provider` | Session route | Optional explicit LLM provider id (must be supplied together with `model`). |
| `model` | Session route | Optional explicit model id (must be supplied together with `provider`). |

Unknown keys are rejected rather than ignored, so a typo in `cordis.patch.yml` fails loudly at load time.

## Architecture

- **Host (`index.js`, `src/host.js`, `src/context.js`)** — Registers `POST /api/next-step-suggestion/suggest` and `GET|POST /api/next-step-suggestion/config` on `ctx.webServer` behind `ctx.connection.requestRejection` authentication, verifies `agent.status === 'idle'` and `turn/end` (`completed`) on `ctx.agents`, extracts bounded context, deduplicates per `(sessionId, turn)`, calls `ctx.llm.prepareCall` at minimum reasoning effort without tools, and aborts in-flight calls on `agent/status` (`running`) or `session/disposed`.
- **Client (`client.js`, `src/client-core.js`, `src/client-entry.js`)** — Registers into `conversation.input.overlay` and `plugins.bundle.config`, subscribes to `useSession`, `useInput`, `useProjection('turnOutline' | 'conversationContinuation')`, `ctx.inputTriggers`, and `ctx.commandUi`, styles exclusively with `--dsw-*` theme tokens, and arbitrates bubble-phase `keydown` events after Lexical's `COMMAND_PRIORITY_CRITICAL` handlers.

`client.js` is generated from `src/client-core.js` and `src/client-entry.js`; do not edit it by hand. See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for the build contract and the test layout.

## Project layout

```text
dsh-next-step-suggestion/
├── index.js               # Host entry: routes, lifecycle listeners
├── client.js              # Generated browser bundle (do not edit)
├── src/
│   ├── context.js         # Bounded turn-context extraction + output sanitizing
│   ├── host.js            # Coordinator, config schema, HTTP routes
│   ├── client-core.js     # Pure state machine, key arbitration, CSS, locale dictionaries
│   └── client-entry.js    # Overlay + config card components
├── scripts/build-client.mjs   # Deterministic bundler for client.js
├── tests/                 # node:test suites (context, host, client, packaging)
├── locale/{en,zh}.json    # Plugin metadata and detail page
├── docs/                  # Detail document + preview images + development notes
├── cordis.patch.yml       # Loader patch that inserts the plugin
└── icon.svg
```

## Development

```sh
npm run build        # Regenerate client.js from src/
npm run build:check  # Fail if client.js is stale (used before release)
npm test             # Run the node:test suites
npm pack --dry-run   # Inspect the published file list
```

No dependencies are installed for development: the build is a small Node script and the tests use the built-in `node:test` runner.

## Compatibility

| Item | Requirement |
| --- | --- |
| Node.js | `^22.19.0 \|\| >=24.0.0` |
| DeepSeek Harness | `>=0.2.2-rc.1 <0.3.0-0` |
| Client platform | `web` |

## License

[MIT](LICENSE)
