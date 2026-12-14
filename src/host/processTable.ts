// The Windows process table (pid, parent pid, command line), through
// PowerShell's CIM. Takes 1-2 s, so it runs in the background, never on a
// shutdown's clock. No vscode import.

import { execFile } from "node:child_process";
import * as path from "node:path";

import type { ProcessRow } from "../logic/viewerPids";

const SCRIPT =
  "[Console]::OutputEncoding = [Text.Encoding]::UTF8; " +
  "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,CommandLine | " +
  "ConvertTo-Json -Compress";

/** undefined when it could not be read. */
export function readProcessTable(timeoutMs = 15_000): Promise<ProcessRow[] | undefined> {
  const powershell = path.join(
    process.env.SystemRoot ?? "C:\\Windows",
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  return new Promise((resolve) => {
    execFile(
      powershell,
      ["-NoProfile", "-NonInteractive", "-Command", SCRIPT],
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024 },
      (err, stdout) => {
        if (err) return resolve(undefined);
        try {
          const parsed: unknown = JSON.parse(String(stdout).trim() || "[]");
          const rows = Array.isArray(parsed) ? parsed : [parsed];
          resolve(
            rows.filter(
              (r): r is ProcessRow =>
                typeof r === "object" &&
                r !== null &&
                typeof (r as ProcessRow).ProcessId === "number" &&
                typeof (r as ProcessRow).ParentProcessId === "number",
            ),
          );
        } catch {
          resolve(undefined);
        }
      },
    );
  });
}
