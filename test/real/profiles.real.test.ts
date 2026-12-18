// A Hermes profile per folder (issue #3) against the REAL Hermes, in the
// sandboxed home (see harness.ts): a "work" profile is made as a copy of the
// sandbox's settings (so it talks to the fake model too), Hermes Studio lists
// it, picks it, and a chat started with `-p work` lands in work's home, not
// in default's.
//
// Opt-in: HERMES_STUDIO_REAL=1, Windows only.

import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";

import { afterAll, beforeAll, expect, it } from "vitest";

import { runHermes } from "../../src/host/accountUsage";
import { HermesClient } from "../../src/host/hermesClient";
import { ProfileService } from "../../src/host/profiles";
import type { ProfilesView } from "../../src/shared/profiles";
import {
  assertFakeProvider,
  createHermesSandbox,
  type FakeModel,
  FIXTURE_MODEL,
  type HermesSandbox,
  RUN_REAL,
  startFakeModel,
} from "./harness";

let fake: FakeModel;
let box: HermesSandbox;
let workHome = "";

/** A gateway a profile's chat started, from that profile's own pid file. */
function stopGateway(home: string): void {
  try {
    const info = JSON.parse(fs.readFileSync(path.join(home, "gateway.pid"), "utf8")) as {
      pid?: number;
      hermes_home?: string;
    };
    if (typeof info.pid !== "number" || !info.hermes_home?.startsWith(box.root)) return;
    execFileSync(
      path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "taskkill.exe"),
      ["/PID", String(info.pid), "/T", "/F"],
      { windowsHide: true, stdio: "ignore" },
    );
  } catch {
    // none, or already gone
  }
}

beforeAll(async () => {
  if (!RUN_REAL) return;
  fake = await startFakeModel();
  box = createHermesSandbox({ fakeModel: fake, parentDir: process.env.HERMES_STUDIO_REAL_TMPDIR });
  // --no-alias: no wrapper script on the real PATH.
  const made = await runHermes(
    box.command,
    box.env,
    ["profile", "create", "work", "--clone", "--no-alias"],
    90_000,
  );
  if (made.code !== 0) throw new Error(`profile create failed: ${made.stderr || made.stdout}`);
  workHome = path.join(box.hermesHome, "profiles", "work");
}, 120_000);

afterAll(async () => {
  if (workHome) stopGateway(workHome);
  box?.dispose();
  await fake?.close();
});

it.skipIf(!RUN_REAL)(
  "lists the profiles, and a chat in the picked profile lands in its home",
  async () => {
    let pick: string | undefined;
    let view: ProfilesView | null = null;
    const logs: string[] = [];
    const profiles = new ProfileService({
      hermes: () => box.command,
      run: (command, args, timeoutMs) => runHermes(command, box.env, args, timeoutMs),
      root: box.hermesHome,
      chosen: () => pick,
      setChosen: (n) => {
        pick = n;
      },
      publish: (v) => {
        view = v;
      },
      log: (l) => logs.push(l),
      debounceMs: 0,
    });
    await profiles.read();
    if (!view) throw new Error(`no list: ${logs.join("\n")}`);
    const listed = view as ProfilesView;
    expect(listed.profiles.map((p) => p.name)).toEqual(["default", "work"]);
    expect(listed.profiles.find((p) => p.name === "work")?.model).toBe(FIXTURE_MODEL);
    expect(listed.current).toBe("default");
    expect(profiles.cliArgs()).toEqual([]);

    expect(await profiles.choose("work")).toBe(true);
    expect(profiles.cliArgs()).toEqual(["-p", "work"]);
    expect(path.resolve(profiles.home())).toBe(path.resolve(workHome));

    const c = new HermesClient({
      command: box.command,
      args: [...profiles.cliArgs(), "acp"],
      cwd: box.cwd,
      env: box.env,
      log: (l) => logs.push(l),
      onStderrLine: () => undefined,
      onSessionUpdate: () => undefined,
      onPermissionRequest: async () => ({ outcome: { outcome: "cancelled" } }) as never,
      onExit: () => undefined,
    });
    try {
      await c.start();
      const res = await c.newSession(box.cwd);
      assertFakeProvider(res);
      const id = res.sessionId;
      // Hermes keeps sessions in its home's state.db (and its write-ahead log).
      const has = (home: string) =>
        ["state.db", "state.db-wal"].some((f) => {
          try {
            return fs.readFileSync(path.join(home, f)).includes(Buffer.from(id));
          } catch {
            return false;
          }
        });
      const end = Date.now() + 15_000;
      while (!has(workHome) && Date.now() < end) await new Promise((r) => setTimeout(r, 250));
      expect(has(workHome)).toBe(true);
      expect(has(box.hermesHome)).toBe(false);
    } finally {
      await c.shutdown();
    }
  },
  180_000,
);
