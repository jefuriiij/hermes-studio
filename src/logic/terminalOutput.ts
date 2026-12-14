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
  const lines = text.replace(CONTROL, "").split("\n").map(screenLine);
  // Index walks, not shift(): an output of many empty lines stays linear.
  let start = 0;
  let end = lines.length;
  while (start < end && !lines[start]) start++;
  while (end > start && !lines[end - 1]) end--;
  return lines.slice(start, end).join("\n");
}

/**
 * One line as the terminal showed it, in one pass (a progress bar can rewrite
 * a line thousands of times): "\r" moves the cursor to the line's start and
 * "\b" one column left; what is written next overwrites what is there.
 */
function screenLine(line: string): string {
  const cells: string[] = [];
  let col = 0;
  for (const ch of line) {
    if (ch === "\r") col = 0;
    else if (ch === "\b") col = Math.max(0, col - 1);
    else cells[col++] = ch;
  }
  // trimEnd, not /\s+$/: that regex is quadratic on a long run of spaces.
  return cells.join("").trimEnd();
}

/** The end of the output, and how many lines were left out before it. */
export function tailOutput(
  text: string,
  maxLines = TERMINAL_LINES,
  maxChars = TERMINAL_CHARS,
): { output: string; cut: number } {
  const lines = text ? text.split("\n") : [];
  // From the end: whole lines while they fit (one pass), at least one line.
  let from = lines.length;
  let size = -1; // no "\n" before the first line kept
  while (from > 0 && lines.length - from < maxLines) {
    const next = size + 1 + (lines[from - 1]?.length ?? 0);
    if (next > maxChars && from < lines.length) break;
    size = next;
    from--;
  }
  let output = lines.slice(from).join("\n");
  if (output.length > maxChars) output = output.slice(-maxChars);
  return { output, cut: from };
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
