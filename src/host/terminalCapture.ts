// The last command run in each VS Code terminal, for "+" → Terminal (issue #2,
// mock boards 30A/B). VS Code's shell integration says when a command starts
// and ends, streams its output and gives its exit code; only terminals with
// shell integration report anything. After a window reload a revived terminal
// may report nothing until a new shell starts: the menu then says "no
// terminal command yet". Kept in memory only, never written anywhere.

import * as vscode from "vscode";

import { terminalLabel, terminalRun } from "../logic/terminalOutput";
import type { TerminalHint, TerminalRun } from "../shared/protocol";

/** Raw output kept per command while it runs (the end; codes still in). */
const RAW_MAX = 400_000;

interface Capture {
  terminal: vscode.Terminal;
  command: string;
  raw: string;
  exitCode?: number;
  ended: boolean;
  read: boolean;
}

export class TerminalCapture implements vscode.Disposable {
  private readonly last = new Map<vscode.Terminal, TerminalRun>();
  /** The terminal of the newest finished command. */
  private newest?: vscode.Terminal;
  private readonly running = new Map<vscode.TerminalShellExecution, Capture>();
  private readonly subs: vscode.Disposable[] = [];

  constructor(private readonly changed: () => void) {
    this.subs.push(
      vscode.window.onDidStartTerminalShellExecution((e) => this.started(e)),
      vscode.window.onDidEndTerminalShellExecution((e) => {
        const c = this.running.get(e.execution);
        if (!c) return;
        c.ended = true;
        if (e.exitCode !== undefined) c.exitCode = e.exitCode;
        this.finish(e.execution, c);
      }),
      vscode.window.onDidChangeActiveTerminal(() => this.changed()),
      vscode.window.onDidChangeTerminalShellIntegration(() => this.changed()),
      vscode.window.onDidCloseTerminal((t) => {
        this.last.delete(t);
        if (this.newest === t) this.newest = undefined;
        this.changed();
      }),
    );
  }

  /** What "+" → Terminal adds: the terminal you are in, else the newest. */
  pick(): TerminalRun | undefined {
    const active = vscode.window.activeTerminal;
    return (
      (active && this.last.get(active)) ?? (this.newest ? this.last.get(this.newest) : undefined)
    );
  }

  get hint(): TerminalHint | null {
    const run = this.pick();
    return run ? { command: terminalLabel(run), shell: run.shell } : null;
  }

  /**
   * With nothing captured: the terminal you are in when it cannot report
   * commands. VS Code adds shell integration to pwsh, Windows PowerShell and
   * bash (Git Bash), never to cmd; until it is on, no command is seen.
   */
  get blind(): string | null {
    if (this.pick()) return null;
    const active = vscode.window.activeTerminal;
    return active && !active.shellIntegration ? active.name : null;
  }

  dispose(): void {
    for (const s of this.subs) s.dispose();
    this.running.clear();
    this.last.clear();
  }

  private started(e: vscode.TerminalShellExecutionStartEvent): void {
    const command = e.execution.commandLine.value;
    // An empty Enter fires these events too, with no command and no output.
    if (!command.trim()) return;
    const c: Capture = { terminal: e.terminal, command, raw: "", ended: false, read: false };
    this.running.set(e.execution, c);
    void (async () => {
      try {
        for await (const chunk of e.execution.read()) {
          c.raw += chunk;
          if (c.raw.length > RAW_MAX) c.raw = c.raw.slice(-RAW_MAX);
        }
      } catch {
        // the terminal closed mid-command: keep what came
      }
      c.read = true;
      this.finish(e.execution, c);
    })();
  }

  /** Once the command ended AND its output is read, it is the terminal's last. */
  private finish(execution: vscode.TerminalShellExecution, c: Capture): void {
    if (!c.ended || !c.read || this.running.get(execution) !== c) return;
    this.running.delete(execution);
    this.last.set(c.terminal, terminalRun(c.terminal.name, c.command, c.raw, c.exitCode));
    this.newest = c.terminal;
    this.changed();
  }
}
