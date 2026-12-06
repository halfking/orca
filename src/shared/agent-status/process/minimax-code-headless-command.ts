const MINIMAX_CODE_HEADLESS_COMMANDS: ReadonlySet<string> = new Set([
  'exec',
  'acp',
  'app-server',
  'login',
  'logout',
  'update',
  'provider',
  'plugin',
  'mcp',
  'init',
  'ppt',
  'app'
])

/** Subcommands from `mcode --help` do not start the interactive TUI. */
export function isMiniMaxCodeHeadlessCommand(tokens: readonly string[]): boolean {
  for (let index = 1; index < tokens.length; index += 1) {
    const token = tokens[index]
    if (token === '--') {
      return false
    }
    if (!token.startsWith('-')) {
      return MINIMAX_CODE_HEADLESS_COMMANDS.has(token)
    }
  }
  return false
}
