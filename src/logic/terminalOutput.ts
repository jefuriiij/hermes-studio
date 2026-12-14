// The composer's "+" → Terminal (issue #2, mock boards 30A/B): the last
// command you ran in a VS Code terminal, its exit code and its output, as
// Hermes gets it. VS Code's shell integration gives the output raw, with the
// terminal's colour and cursor codes and its own markers (OSC 633); this
// cleans it, keeps the end (errors are usually last) and writes the note.
// Pure: no vscode.

import type { TerminalRun } from "../shared/protocol";

/** Lines kept: the end of the output. */
export const TERMINAL_LINES = 200;
/** Characters kept, from the end. */
export const TERMINAL_CHARS = 50_000;

/* biome-ignore-start lint/suspicious/noControlCharactersInRegex: terminal escape codes are control characters */
// OSC: ESC ] … ended by BEL or ESC \ (window titles, links, VS Code's markers).
const OSC = /\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)?/g;
// CSI: ESC [ params intermediates final (colours, cursor moves, erase).
const CSI = /\u001b\[[0-?]*[ -/]*[@-~]/g;
// Character sets (ESC ( B) and any other two-byte escape.
const ESC2 = /\u001b(?:[()*+][0-9A-Za-z]|[@-Z\\-_=><78])/g;
// Other control characters, but not tab, newline, carriage return, backspace.
const CONTROL = /[\u0000-\u0007\u000b\u000c\u000e-\u001f\u007f]/g;
// A lone ESC left after the rest.
const LONE_ESC = /\u001b/g;
/* biome-ignore-end lint/suspicious/noControlCharactersInRegex: terminal escape codes are control characters */

/** The output as a person saw it: no escape codes; a line rewritten in place
 *  (a progress bar) keeps what it showed last. */
export function cleanTerminalOutput(raw: string): string {
  const text = raw
    .replace(OSC, "")
    .replace(CSI, "")
    .replace(ESC2, "")
    .replace(LONE_ESC, "")
    .replace(/\r\n/g, "\n");
  const lines = text.split("\n").map((line) => {
    // "\r" goes back to the line's start: the last thing written there shows.
    const parts = line.split("\r");
    let shown = "";
    for (const p of parts) shown = p.length >= shown.length ? p : p + shown.slice(p.length);
    // A backspace removes the character before it.
    let out = "";
    for (const ch of shown.replace(CONTROL, "")) out = ch === "\b" ? out.slice(0, -1) : out + ch;
    return out.replace(/\s+$/, "");
  });
  while (lines.length && !lines[0]) lines.shift();
  while (lines.length && !lines.at(-1)) lines.pop();
  return lines.join("\n");
}

/** The end of the output, and how many lines were left out before it. */
export function tailOutput(
  text: string,
  maxLines = TERMINAL_LINES,
  maxChars = TERMINAL_CHARS,
): { output: string; cut: number } {
  const lines = text ? text.split("\n") : [];
  let keep = lines.slice(-maxLines);
  while (keep.length > 1 && keep.join("\n").length > maxChars) keep = keep.slice(1);
  let output = keep.join("\n");
  if (output.length > maxChars) output = output.slice(-maxChars);
  return { output, cut: lines.length - keep.length };
}

/** One finished command, cleaned and cut to what Hermes gets. */
export function terminalRun(
  shell: string,
  command: string,
  rawOutput: string,
  exitCode: number | undefined,
): TerminalRun {
  const { output, cut } = tailOutput(cleanTerminalOutput(rawOutput));
  return {
    shell: oneLine(shell, 60) || "terminal",
    command: command.trim().slice(0, 2000),
    ...(exitCode !== undefined ? { exitCode } : {}),
    output,
    cut,
  };
}

/** The chip's label: the command's first line, short. */
export function terminalLabel(run: TerminalRun): string {
  return oneLine(run.command, 40) || "Last command";
}

/** A fence longer than any backtick run inside, so the output cannot close it. */
function fence(text: string): string {
  let longest = 0;
  for (const m of text.matchAll(/`+/g)) longest = Math.max(longest, m[0].length);
  return "`".repeat(Math.max(3, longest + 1));
}

/** What Hermes gets: a note with the command and exit code, then the output. */
export function terminalText(run: TerminalRun): string {
  const code = run.exitCode === undefined ? "exit code unknown" : `exit code ${run.exitCode}`;
  const cut = run.cut > 0 ? ` The first ${run.cut} lines of its output are left out.` : "";
  const cmd = run.command.includes("\n") ? "the command below" : run.command;
  const head = `[The user ran this in the VS Code terminal "${run.shell}": ${cmd} (${code}).${cut}]`;
  const command = run.command.includes("\n")
    ? `\n${fence(run.command)}\n${run.command}\n${fence(run.command)}`
    : "";
  const body = run.output || "(no output)";
  const f = fence(body);
  return `${head}${command}\n${f}text\n${body}\n${f}`;
}

function oneLine(text: string, max: number): string {
  const line = (text.trim().split(/\r?\n/)[0] ?? "").trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}
