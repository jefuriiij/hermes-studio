import * as path from "node:path";

import { describe, expect, it } from "vitest";

import { AccountUsageService } from "../src/host/accountUsage";
import type { RunResult } from "../src/host/accountUsage";
import { ProfileService } from "../src/host/profiles";
import { SkillCatalog } from "../src/host/skillCatalog";
import { parseRuntimeCommand } from "../src/logic/memoryReview";
import { parseProfiles, profilesCommand } from "../src/logic/profiles";
import { isProfileName, profileColor, type ProfilesView } from "../src/shared/profiles";
import { isWebviewToHost } from "../src/shared/protocol";

const PRINTED = JSON.stringify([
  "C:\\Users\\sam\\AppData\\Local\\hermes\\tools\\python.exe",
  "-I",
  "-c",
  "import os, sys, runpy; import hermes_bootstrap; runpy.run_module('hermes_cli.main', run_name='__main__', alter_sys=True)",
]);
const ROOT = "C:\\Users\\sam\\AppData\\Local\\hermes";
const WORK = path.join(ROOT, "profiles", "work");
const answer = (data: unknown) => `HERMES_STUDIO_PROFILES ${JSON.stringify(data)}`;
const LIST = {
  profiles: [
    { name: "default", home: ROOT, model: "claude-opus-5-5" },
    { name: "work", home: WORK, model: "gpt-5.5" },
  ],
  active: "default",
};

describe("profile names and colours", () => {
  it("follows Hermes's own rule for names", () => {
    expect(isProfileName("work")).toBe(true);
    expect(isProfileName("client_acme-2")).toBe(true);
    expect(isProfileName("Work")).toBe(false);
    expect(isProfileName("-x")).toBe(false);
    expect(isProfileName("a b")).toBe(false);
    expect(isProfileName("../x")).toBe(false);
    expect(isProfileName(5)).toBe(false);
  });

  it("default is neutral; any other name always gets the same colour, never yellow", () => {
    expect(profileColor("default")).toBe("neutral");
    expect(profileColor("work")).toBe(profileColor("work"));
    const seen = new Set(Array.from({ length: 60 }, (_, i) => profileColor(`p${i}`)));
    expect(seen.has("neutral")).toBe(false);
    expect([...seen].every((c) => ["blue", "purple", "green", "cyan", "red"].includes(c))).toBe(
      true,
    );
    expect(seen.size).toBeGreaterThan(3);
  });

  it("the webview may only ask for a real profile name", () => {
    expect(isWebviewToHost({ type: "setProfile", name: "work" })).toBe(true);
    expect(isWebviewToHost({ type: "setProfile", name: "../../x" })).toBe(false);
    expect(isWebviewToHost({ type: "setProfile" })).toBe(false);
  });
});

describe("Hermes's profile list", () => {
  it("is read from the marked line", () => {
    const out = ["Warning: something", answer({ ...LIST, active: "work" }), ""].join("\r\n");
    expect(parseProfiles(out)).toEqual({
      profiles: [
        { name: "default", home: ROOT, model: "claude-opus-5-5" },
        { name: "work", home: WORK, model: "gpt-5.5" },
      ],
      active: "work",
    });
  });

  it("drops bad names and duplicates; a sticky default that is gone reads as default", () => {
    const r = parseProfiles(
      answer({
        profiles: [
          { name: "default", home: ROOT, model: "" },
          { name: "work", home: WORK },
          { name: "work", home: "elsewhere" },
          { name: "Bad Name", home: "x" },
          { name: "nohome" },
        ],
        active: "deleted-one",
      }),
    );
    expect(r).toEqual({
      profiles: [
        { name: "default", home: ROOT },
        { name: "work", home: WORK },
      ],
      active: "default",
    });
  });

  it("is undefined without an answer, or without default", () => {
    expect(parseProfiles("")).toBeUndefined();
    expect(parseProfiles("HERMES_STUDIO_PROFILES {oops")).toBeUndefined();
    expect(
      parseProfiles(answer({ profiles: [{ name: "work", home: WORK }], active: "work" })),
    ).toBeUndefined();
  });

  it("the script runs in Hermes's interpreter, with no argument from us", () => {
    const rt = parseRuntimeCommand(PRINTED);
    if (!rt) throw new Error("no runtime");
    const { command, args } = profilesCommand(rt);
    expect(command).toBe(rt.command);
    expect(args.slice(0, 2)).toEqual(["-I", "-c"]);
    expect(args[2]).toContain("list_profile_names");
    expect(args).toHaveLength(3);
  });
});

describe("ProfileService", () => {
  function setup(o: { pick?: string; answers?: RunResult[]; dirs?: string[]; sticky?: string }) {
    let pick = o.pick;
    const published: (ProfilesView | null)[] = [];
    const logs: string[] = [];
    const answers = [...(o.answers ?? [])];
    const calls: string[][] = [];
    const svc = new ProfileService({
      hermes: () => "hermes.exe",
      run: async (_c, args) => {
        calls.push([...args]);
        if (args[0] === "--print-runtime-command") return { code: 0, stdout: PRINTED, stderr: "" };
        return answers.shift() ?? { code: 1, stdout: "", stderr: "no answer" };
      },
      root: ROOT,
      chosen: () => pick,
      setChosen: (n) => {
        pick = n;
      },
      publish: (v) => published.push(v),
      log: (l) => logs.push(l),
      debounceMs: 0,
      exists: (p) => (o.dirs ?? []).includes(p),
      readText: (p) => (p === path.join(ROOT, "active_profile") ? o.sticky : undefined),
    });
    return { svc, published, logs, calls, pick: () => pick };
  }
  const ok = (data: unknown = LIST) => ({ code: 0, stdout: answer(data), stderr: "" });

  it("no pick: Hermes's own default, no -p, the root's home (as before)", () => {
    const t = setup({});
    expect(t.svc.current).toBe("default");
    expect(t.svc.cliArgs()).toEqual([]);
    expect(t.svc.home()).toBe(ROOT);
  });

  it("no pick, a sticky default: the panels read that profile (no -p: Hermes applies it)", () => {
    const t = setup({ sticky: "\uFEFFwork\n", dirs: [WORK] });
    expect(t.svc.current).toBe("work");
    expect(t.svc.cliArgs()).toEqual([]);
    expect(t.svc.home()).toBe(WORK);
  });

  it("a pick: -p and that profile's home, before the list is read too", () => {
    const t = setup({ pick: "work", dirs: [WORK] });
    expect(t.svc.cliArgs()).toEqual(["-p", "work"]);
    expect(t.svc.home()).toBe(WORK);
    expect(t.svc.view).toBeNull();
  });

  it("a pick whose folder is gone is ignored, then forgotten once Hermes's list says so", async () => {
    const t = setup({ pick: "old", answers: [ok()] });
    expect(t.svc.cliArgs()).toEqual([]);
    t.svc.want();
    await new Promise((r) => setTimeout(r, 20));
    expect(t.pick()).toBeUndefined();
    expect(t.logs.some((l) => l.includes('"old" is gone'))).toBe(true);
  });

  it("reads nothing until the chat opened; then publishes the list", async () => {
    const t = setup({ answers: [ok()] });
    t.svc.refresh();
    await new Promise((r) => setTimeout(r, 20));
    expect(t.calls).toEqual([]);
    t.svc.want();
    await new Promise((r) => setTimeout(r, 20));
    expect(t.published.at(-1)).toEqual({
      profiles: [
        { name: "default", model: "claude-opus-5-5" },
        { name: "work", model: "gpt-5.5" },
      ],
      current: "default",
      hermesDefault: "default",
    });
  });

  it("choose saves only a profile Hermes lists", async () => {
    const t = setup({ answers: [ok()] });
    expect(await t.svc.choose("work")).toBe(false); // list not read yet
    await t.svc.read();
    expect(await t.svc.choose("nope")).toBe(false);
    expect(await t.svc.choose("work")).toBe(true);
    expect(t.pick()).toBe("work");
    expect(t.svc.cliArgs()).toEqual(["-p", "work"]);
    expect(t.svc.home()).toBe(WORK);
    expect(t.published.at(-1)?.current).toBe("work");
  });

  it("a failed read is logged once and keeps working without a list", async () => {
    const fail = { code: 1, stdout: "", stderr: "ImportError: list_profile_names" };
    const t = setup({ answers: [fail, fail] });
    await t.svc.read();
    await t.svc.read();
    expect(t.logs.filter((l) => l.includes("could not ask Hermes for its profiles"))).toHaveLength(
      1,
    );
    expect(t.svc.view).toBeNull();
    expect(t.svc.current).toBe("default");
  });
});

describe("a profile switch elsewhere", () => {
  it("the / skills of another profile are not shown", async () => {
    let home = ROOT;
    const published: unknown[] = [];
    const ok = {
      code: 0,
      stdout: `HERMES_STUDIO_SKILLS ${JSON.stringify([{ name: "a" }])}`,
      stderr: "",
    };
    const catalog = new SkillCatalog({
      hermes: () => "hermes.exe",
      run: async (_c, args) =>
        args[0] === "--print-runtime-command" ? { code: 0, stdout: PRINTED, stderr: "" } : ok,
      folder: () => "C:\\Users\\sam\\my-app",
      scope: () => home,
      publish: (s) => published.push(s),
      log: () => undefined,
      debounceMs: 0,
    });
    await catalog.read();
    expect(catalog.snapshot).toEqual([{ name: "a" }]);
    home = WORK;
    expect(catalog.snapshot).toBeNull();
  });

  it("usage read for the old profile is dropped", async () => {
    let release: (r: RunResult) => void = () => undefined;
    const published: unknown[] = [];
    const usage = new AccountUsageService({
      publish: (u) => published.push(u),
      log: () => undefined,
      now: () => 0,
      runner: () => () => new Promise<RunResult>((r) => (release = r)),
    });
    usage.refresh(["anthropic"]);
    usage.clear();
    release({ code: 0, stdout: "{}", stderr: "" });
    await new Promise((r) => setTimeout(r, 0));
    expect(usage.snapshot.byProvider).toEqual({});
  });
});
