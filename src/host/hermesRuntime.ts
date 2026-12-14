// Hermes's interpreter set-up (`hermes --print-runtime-command`), asked once
// per launcher: a `hermes update` keeps the launcher; a failed ask is asked
// again next time. Used by the Memory tab's answers and the "/" menu's skills.
// No vscode import: tests drive it with a fake runner.

import { type HermesRuntime, parseRuntimeCommand } from "../logic/memoryReview";
import type { RunResult } from "./accountUsage";

export type Run = (
  command: string,
  args: readonly string[],
  timeoutMs: number,
) => Promise<RunResult>;

const RUNTIME_MS = 20_000;

export class HermesRuntimes {
  private known?: { launcher: string; rt: HermesRuntime | null };

  constructor(
    private readonly run: Run,
    private readonly log: (line: string) => void,
  ) {}

  async get(launcher: string): Promise<HermesRuntime | undefined> {
    if (this.known?.launcher === launcher && this.known.rt) return this.known.rt;
    const r = await this.run(launcher, ["--print-runtime-command"], RUNTIME_MS);
    const rt = r.code === 0 ? (parseRuntimeCommand(r.stdout) ?? null) : null;
    if (!rt) this.log(`[ext] hermes --print-runtime-command: no usable answer (exit ${r.code})`);
    this.known = { launcher, rt };
    return rt ?? undefined;
  }
}
