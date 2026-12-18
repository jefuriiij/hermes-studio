// The "/" menu's skills, read from Hermes's own catalog for the open folder
// (logic/skillCatalog.ts says why). Debounced, one read at a time. A read that
// fails keeps the last list; with none, the menu uses the skills the panels
// read from Hermes's skills folder. No vscode import: tests drive it with a
// fake runner.

import { catalogCommand, parseCatalog } from "../logic/skillCatalog";
import type { SlashSkill } from "../shared/chat";
import { HermesRuntimes, type Run } from "./hermesRuntime";

export interface SkillCatalogDeps {
  /** The resolved Hermes launcher; undefined when Hermes is not found. */
  hermes: () => string | undefined;
  run: Run;
  /** The open folder: its trusted project skills count. */
  folder: () => string | undefined;
  /** What else the list depends on: the Hermes profile's home (issue #3). */
  scope?: () => string;
  publish: (skills: SlashSkill[] | null) => void;
  log: (line: string) => void;
  /** Debounce, in ms (tests: 0). */
  debounceMs?: number;
}

const CATALOG_MS = 30_000;
const DEBOUNCE_MS = 1_000;

export class SkillCatalog {
  private readonly runtimes: HermesRuntimes;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private reading = false;
  private again = false;
  private list: SlashSkill[] | null = null;
  /** The folder and profile the list is for: another's list is not shown. */
  private listKey: string | undefined;
  private failedOnce = false;
  /** The chat was opened: only then is the list worth Hermes's ~2 s Python
   *  start. The extension loads when VS Code starts (for the terminal's
   *  commands), and most of those starts never open the chat. */
  private wanted = false;

  constructor(private readonly deps: SkillCatalogDeps) {
    this.runtimes = new HermesRuntimes(deps.run, deps.log);
  }

  /** The last list (null: none yet, or it was for another folder). */
  get snapshot(): SlashSkill[] | null {
    return this.listKey === this.key() ? this.list : null;
  }

  private key(): string {
    return `${this.deps.folder() ?? ""}\u0000${this.deps.scope?.() ?? ""}`;
  }

  /** The chat is on screen: read the list the first time, and from now on
   *  whenever refresh() is asked. */
  want(): void {
    if (this.wanted) return;
    this.wanted = true;
    this.refresh();
  }

  /** Read the list again soon (several calls in a row read once). Nothing
   *  until the chat was opened (want()). */
  refresh(): void {
    if (!this.wanted) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.read();
    }, this.deps.debounceMs ?? DEBOUNCE_MS);
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
  }

  /** Reads now; resolves when done (tests await it). */
  async read(): Promise<void> {
    if (this.reading) {
      this.again = true;
      return;
    }
    this.reading = true;
    try {
      await this.readOnce();
    } finally {
      this.reading = false;
      if (this.again) {
        this.again = false;
        void this.read();
      }
    }
  }

  private async readOnce(): Promise<void> {
    const folder = this.deps.folder();
    const key = this.key();
    if (this.listKey !== key && this.list) {
      // Another folder or profile: its skills differ. Back to the panels'
      // list until this one's is read.
      this.list = null;
      this.deps.publish(null);
    }
    const launcher = this.deps.hermes();
    if (!launcher) return;
    const rt = await this.runtimes.get(launcher);
    if (!rt) return;
    const { command, args } = catalogCommand(rt, folder);
    const r = await this.deps.run(command, args, CATALOG_MS);
    const skills = r.code === 0 ? parseCatalog(r.stdout) : undefined;
    if (!skills) {
      // Logged once: an older Hermes fails the same way on every read.
      if (!this.failedOnce) {
        this.failedOnce = true;
        this.deps.log(
          `[ext] could not ask Hermes for its skills (exit ${r.code}); the "/" menu shows Hermes's skills folder only: ${(r.stderr || r.stdout).trim().slice(-300)}`,
        );
      }
      return;
    }
    this.failedOnce = false;
    // The folder or profile changed while Hermes answered: that read is next.
    if (this.key() !== key) {
      this.again = true;
      return;
    }
    this.list = skills;
    this.listKey = key;
    this.deps.publish(skills);
  }
}
