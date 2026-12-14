// The "/" menu's skills, as Hermes itself finds them for a folder (issue #5).
// `hermes acp` advertises only its own commands, never the skills, and the
// skills live in more places than Hermes's skills folder: a trusted project's
// .hermes/skills and .agents/skills, skills.create_dir, skills.external_dirs,
// and skills that plugins register ("openspec:propose"). Rather than copy
// those rules, the host runs Hermes's own catalog in Hermes's own interpreter
// (the same set-up as logic/memoryReview.ts): tools/skills_tool.py
// find_all_skills (the names skill_view loads, for the session's folder) and
// agent/skill_commands.py get_plugin_skill_commands. Read only. Pure: no
// vscode, no child processes.

import type { SlashSkill } from "../shared/chat";
import { isSkillName } from "../shared/skillName";
import type { HermesRuntime } from "./memoryReview";

/** The answer's line starts with this, so nothing else Hermes prints counts. */
const MARK = "HERMES_STUDIO_SKILLS ";
const MAX_SKILLS = 2000;
const MAX_DESCRIPTION = 300;

const SCRIPT = `
import json, sys
from agent.runtime_cwd import set_session_cwd
if sys.argv[1]:
    set_session_cwd(sys.argv[1])
from tools.skills_tool import find_all_skills
out = [{"name": s["name"], "description": s.get("description") or ""} for s in find_all_skills()]
try:
    from agent.skill_commands import get_plugin_skill_commands
    out += [{"name": i["name"], "description": i.get("description") or ""}
            for i in get_plugin_skill_commands().values()]
except Exception as e:
    print("plugin skills: %s" % e, file=sys.stderr)
print(${JSON.stringify(MARK)} + json.dumps(out))
`;

/** The command line: Hermes's interpreter, its bootstrap + our script, then
 *  the folder as a plain argument ("" = no folder: no project skills). */
export function catalogCommand(
  rt: HermesRuntime,
  folder: string | undefined,
): { command: string; args: string[] } {
  return {
    command: rt.command,
    args: [...rt.args, "-c", `${rt.bootstrap}\n${SCRIPT}`, folder ?? ""],
  };
}

/** The skills in the script's answer, sorted, once each; undefined when the
 *  answer is missing or not understood (the menu then keeps the old list). */
export function parseCatalog(stdout: string): SlashSkill[] | undefined {
  const line = stdout
    .split(/\r?\n/)
    .reverse()
    .find((l) => l.startsWith(MARK));
  if (!line) return undefined;
  let list: unknown;
  try {
    list = JSON.parse(line.slice(MARK.length));
  } catch {
    return undefined;
  }
  if (!Array.isArray(list)) return undefined;
  const byName = new Map<string, SlashSkill>();
  for (const item of list) {
    if (byName.size >= MAX_SKILLS) break;
    if (!item || typeof item !== "object") continue;
    const { name, description } = item as { name?: unknown; description?: unknown };
    // A same-tier duplicate comes as its path ("a/one"): not a "/name".
    if (!isSkillName(name) || byName.has(name)) continue;
    const d = typeof description === "string" ? description.trim() : "";
    byName.set(name, { name, ...(d ? { description: d.slice(0, MAX_DESCRIPTION) } : {}) });
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}
