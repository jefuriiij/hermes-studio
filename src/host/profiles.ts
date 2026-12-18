// The Hermes profile this folder uses (issue #3, mock boards 31A/B). The pick
// is saved per folder (VS Code's workspace state). With no pick, the folder
// follows Hermes's own sticky default, exactly as before. The list comes from
// Hermes itself (logic/profiles.ts), read once the chat opens, like the "/"
// skills. No vscode import: tests drive it with fakes.

import { existsSync, readFileSync } from "node:fs";
import * as path from "node:path";

import {
  type HermesProfile,
  type ProfileList,
  parseProfiles,
  profilesCommand,
} from "../logic/profiles";
import { isProfileName, type ProfilesView } from "../shared/profiles";
import { HermesRuntimes, type Run } from "./hermesRuntime";

export interface ProfileDeps {
  /** The resolved Hermes launcher; undefined when Hermes is not found. */
  hermes: () => string | undefined;
  /** Runs with Hermes's root as HERMES_HOME (the list is the root's). */
  run: Run;
  /** Hermes's root home (%LOCALAPPDATA%\hermes, or HERMES_HOME). */
  root: string;
  /** This folder's saved pick, and saving a new one. */
  chosen: () => string | undefined;
  setChosen: (name: string | undefined) => PromiseLike<void> | void;
  publish: (view: ProfilesView | null) => void;
  log: (line: string) => void;
  /** Debounce, in ms (tests: 0). */
  debounceMs?: number;
  /** Overridable for tests. */
  exists?: (p: string) => boolean;
  readText?: (p: string) => string | undefined;
}

const LIST_MS = 30_000;
const DEBOUNCE_MS = 500;

export class ProfileService {
  private readonly runtimes: HermesRuntimes;
  private list?: ProfileList;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private reading = false;
  private again = false;
  private wanted = false;
  private failedOnce = false;

  constructor(private readonly deps: ProfileDeps) {
    this.runtimes = new HermesRuntimes(deps.run, deps.log);
  }

  /** The profile this folder uses now. */
  get current(): string {
    const pick = this.validPick();
    if (pick) return pick;
    return this.list?.active ?? this.stickyFromDisk();
  }

  /** Its Hermes home: what the panels read and our scripts run with. */
  home(): string {
    const name = this.current;
    const known = this.list?.profiles.find((p) => p.name === name)?.home;
    if (known) return known;
    return name === "default" ? this.deps.root : path.join(this.deps.root, "profiles", name);
  }

  /** Before a Hermes command: `-p <name>` for a pick. No pick: nothing, so
   *  Hermes applies its own sticky default as it always did. */
  cliArgs(): string[] {
    const pick = this.validPick();
    return pick ? ["-p", pick] : [];
  }

  /** null until Hermes's list was read. */
  get view(): ProfilesView | null {
    if (!this.list) return null;
    return {
      profiles: this.list.profiles.map((p: HermesProfile) => ({
        name: p.name,
        ...(p.model ? { model: p.model } : {}),
      })),
      current: this.current,
      hermesDefault: this.list.active,
    };
  }

  /** The chat is on screen: read the list the first time, and from now on
   *  whenever refresh() is asked. */
  want(): void {
    if (this.wanted) return;
    this.wanted = true;
    this.refresh();
  }

  /** Read the list again soon (a profile came or went, or the sticky changed). */
  refresh(): void {
    if (!this.wanted) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.read();
    }, this.deps.debounceMs ?? DEBOUNCE_MS);
  }

  /** Save the pick for this folder. False when Hermes does not list it. */
  async choose(name: string): Promise<boolean> {
    if (!isProfileName(name) || !this.list?.profiles.some((p) => p.name === name)) return false;
    await this.deps.setChosen(name);
    this.deps.publish(this.view);
    return true;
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
    const launcher = this.deps.hermes();
    if (!launcher) return;
    const rt = await this.runtimes.get(launcher);
    if (!rt) return;
    const { command, args } = profilesCommand(rt);
    const r = await this.deps.run(command, args, LIST_MS);
    const list = r.code === 0 ? parseProfiles(r.stdout) : undefined;
    if (!list) {
      if (!this.failedOnce) {
        this.failedOnce = true;
        this.deps.log(
          `[ext] could not ask Hermes for its profiles (exit ${r.code}): ${(r.stderr || r.stdout).trim().slice(-300)}`,
        );
      }
      return;
    }
    this.failedOnce = false;
    this.list = list;
    // A pick whose profile was deleted: the folder follows Hermes's default again.
    const pick = this.deps.chosen();
    if (pick && !list.profiles.some((p) => p.name === pick)) {
      this.deps.log(`[ext] profile "${pick}" is gone: this folder uses Hermes's default again`);
      await this.deps.setChosen(undefined);
    }
    this.deps.publish(this.view);
  }

  /** The saved pick, if it is still a profile (the list, else its folder). */
  private validPick(): string | undefined {
    const pick = this.deps.chosen();
    if (!isProfileName(pick)) return undefined;
    if (this.list) return this.list.profiles.some((p) => p.name === pick) ? pick : undefined;
    if (pick === "default") return pick;
    const exists = this.deps.exists ?? existsSync;
    return exists(path.join(this.deps.root, "profiles", pick)) ? pick : undefined;
  }

  /** Hermes's sticky default before the list is read (one small file). */
  private stickyFromDisk(): string {
    const read =
      this.deps.readText ??
      ((p: string) => {
        try {
          return readFileSync(p, "utf8");
        } catch {
          return undefined;
        }
      });
    const name = read(path.join(this.deps.root, "active_profile"))
      ?.replace(/^\uFEFF/, "")
      .trim();
    if (!isProfileName(name) || name === "default") return "default";
    const exists = this.deps.exists ?? existsSync;
    return exists(path.join(this.deps.root, "profiles", name)) ? name : "default";
  }
}
