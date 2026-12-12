---
name: zcode
description: >-
  Operate Z.AI's ZCode CLI coding agent from Orca: install and remove Orca's
  managed hooks in `~/.zcode/cli/config.json` and, when it already exists,
  `setting.json`; require `hooks.enabled`; detect a ZCode build that cannot
  open a TUI; and treat the composer as ready only after the `╭` frame.
  Use when the user says "zcode", "Z.AI", "~/.zcode", "zcode hooks", or
  "zcode composer". Do not use it for Claude Code, Codex, OpenCode, or Pi.
---

# ZCode

`ORCA` is a placeholder for the executable you resolved in the stub. Substitute it before running.

ZCode has no dedicated `orca zcode` command. Hook install, removal, and status go through the shared agent-hook commands.

## Hooks

```bash
ORCA agent hooks status --json
ORCA agent hooks on --json
ORCA agent hooks off --json
```

Run these on the machine whose hooks you want to manage. Status includes a `zcode` row once the command returns its per-agent list.

Orca writes the managed hooks into:

- `~/.zcode/cli/config.json` on every platform. The path is resolved from the home directory, with no `APPDATA` or XDG branch.
- `~/.zcode/cli/setting.json` only when that file already exists. npm `zcode-app-cli` reads `setting.json`. Orca does not create a stub `setting.json`, because ZCode creates that file on first launch and migrates `config.json` into it.
- The absolute path in `ZCODE_CLI_SETTINGS_FILE`, when that variable is set. A relative override is ignored.

The managed events live under `hooks.events`:

- `SessionStart`
- `UserPromptSubmit`
- `PreToolUse`
- `PermissionRequest`
- `PostToolUse`
- `PostToolUseFailure`
- `Stop`

ZCode does not run hooks while `hooks.enabled` is false. Installation sets `hooks.enabled` to `true`. A status of `installed` requires every managed event and `hooks.enabled: true`. `partial` means a managed command is present and either an event is missing or `hooks.enabled` is false.

Removal deletes Orca's managed commands only. It leaves `hooks.enabled` unchanged so other hooks can keep running.

The local managed script is `zcode-hook.cmd` on Windows and `zcode-hook.sh` elsewhere. A remote SSH install writes the POSIX script.

## Interactive CLI

Hook installation can succeed while the selected `zcode` still cannot open a terminal session. Orca probes a bare `zcode` executable by launching it with no TTY. Output that contains `Cannot find package '@zcode/tui'` or `Cannot find module '@zcode/tui'` means that build has no TUI. `zcode --version` and doctor-style checks do not load the TUI, so they cannot clear this failure.

A probe timeout, a spawn failure, or a custom launch wrapper leaves the capability unknown. Unknown is not evidence that the TUI is missing.

The ZCode desktop app has shipped a runtime that fails this way. Use a `zcode` CLI that includes the TUI, and confirm that `zcode` opens a session outside Orca before treating the failure as an Orca hook problem.

## Composer readiness

Orca waits for the ZCode composer instead of treating render silence as ready. The ready marker is the `╭` corner after ZCode takes over the screen. The official TUI enters the alternate screen. npm `zcode-app-cli` paints one inline synchronized frame. A shell prompt that merely draws `╭` is not the ready signal.

ZCode treats positional text as a subcommand, and `-p` is headless. Orca starts the TUI first and then writes the prompt into the running composer.

## Workers

```bash
ORCA orchestration worker-start --agent zcode --spec "<task>" --json
```

ZCode has no launch-time model catalog. `--model` is rejected with `does not support launch-time model selection`. Omit `--model` and let the worker use the model from ZCode's own config.

## Skills

ZCode loads skills from `~/.zcode/skills`.
