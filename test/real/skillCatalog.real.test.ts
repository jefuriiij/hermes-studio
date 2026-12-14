// The "/" menu's skills (issue #5) against the REAL Hermes, in the sandboxed
// home (see harness.ts): a skill in Hermes's own folder, a project skill in a
// trusted and in an untrusted project, and a skill a plugin registers. The
// list must be the one Hermes itself loads.
//
// Opt-in: HERMES_STUDIO_REAL=1, Windows only.

import * as fs from "node:fs";
import * as path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parse, stringify } from "yaml";

import { runHermes } from "../../src/host/accountUsage";
import { SkillCatalog } from "../../src/host/skillCatalog";
import type { SlashSkill } from "../../src/shared/chat";
import {
  createHermesSandbox,
  type FakeModel,
  type HermesSandbox,
  RUN_REAL,
  startFakeModel,
} from "./harness";

const skill = (dir: string, name: string, description: string) => {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, "SKILL.md"),
    `---\nname: ${name}\ndescription: ${description}\n---\nSay hi.\n`,
  );
};

describe.skipIf(!RUN_REAL)('the "/" menu\'s skills (real hermes.exe, sandboxed)', () => {
  let fake: FakeModel;
  let box: HermesSandbox;
  let trusted: string;
  let untrusted: string;

  beforeAll(async () => {
    fake = await startFakeModel();
    box = createHermesSandbox({
      fakeModel: fake,
      parentDir: process.env.HERMES_STUDIO_REAL_TMPDIR,
    });
    const home = box.hermesHome;
    skill(path.join(home, "skills", "notes", "home-skill"), "home-skill", "In Hermes's folder");

    trusted = path.join(box.root, "trusted-app");
    untrusted = path.join(box.root, "other-app");
    for (const p of [trusted, untrusted]) {
      fs.mkdirSync(path.join(p, ".git"), { recursive: true });
      skill(path.join(p, ".hermes", "skills", "proj-skill"), "proj-skill", "In the project");
    }

    const plugin = path.join(home, "plugins", "fakespec");
    skill(path.join(plugin, "skills", "propose"), "propose", "From a plugin");
    fs.writeFileSync(
      path.join(plugin, "plugin.yaml"),
      "name: fakespec\nversion: 0.1.0\ndescription: test\n",
    );
    fs.writeFileSync(
      path.join(plugin, "__init__.py"),
      'from pathlib import Path\ndef register(ctx):\n    ctx.register_skill("propose", Path(__file__).parent / "skills" / "propose" / "SKILL.md", "From a plugin")\n',
    );

    const configPath = path.join(home, "config.yaml");
    const config = (parse(fs.readFileSync(configPath, "utf8")) ?? {}) as Record<string, unknown>;
    const skills = (config.skills ?? {}) as Record<string, unknown>;
    const plugins = (config.plugins ?? {}) as Record<string, unknown>;
    skills.trusted_project_dirs = [trusted.replace(/\\/g, "/")];
    plugins.enabled = [...((plugins.enabled as string[] | undefined) ?? []), "fakespec"];
    fs.writeFileSync(configPath, stringify({ ...config, skills, plugins }));
  }, 60_000);

  afterAll(async () => {
    box?.dispose();
    await fake?.close();
  });

  async function read(folder: string): Promise<SlashSkill[] | null> {
    const logs: string[] = [];
    let last: SlashSkill[] | null = null;
    const catalog = new SkillCatalog({
      hermes: () => box.command,
      run: (command, args, timeoutMs) => runHermes(command, box.env, args, timeoutMs),
      folder: () => folder,
      publish: (s) => (last = s),
      log: (l) => logs.push(l),
      debounceMs: 0,
    });
    await catalog.read();
    if (!last) throw new Error(`no list: ${logs.join("\n")}`);
    return last;
  }

  it("lists Hermes's own, the trusted project's and the plugin's skills", async () => {
    const names = (await read(trusted))?.map((s) => s.name);
    expect(names).toContain("home-skill");
    expect(names).toContain("proj-skill");
    expect(names).toContain("fakespec:propose");
  }, 60_000);

  it("leaves out an untrusted project's skills, as Hermes does", async () => {
    const names = (await read(untrusted))?.map((s) => s.name);
    expect(names).toContain("home-skill");
    expect(names).not.toContain("proj-skill");
  }, 60_000);
});
