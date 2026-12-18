// Hermes's profiles (issue #3, mock boards 31A/B), as Hermes itself lists
// them. A profile is a separate Hermes home (settings, skills, memory,
// sessions): "default" is the root (%LOCALAPPDATA%\hermes), the others
// <root>/profiles/<name>. Which folders count as live profiles has rules of
// its own (identity markers, half-done deletes: hermes_constants.py
// named_profile_is_live), so the host runs Hermes's own listing in Hermes's
// interpreter, like logic/skillCatalog.ts: hermes_cli/profiles.py
// list_profile_names, resolve_profile_env (the home), get_active_profile (the
// sticky default `hermes profile use` sets). Read only. Pure: no vscode, no
// child processes.

import { isProfileName } from "../shared/profiles";
import type { HermesRuntime } from "./memoryReview";

const MARK = "HERMES_STUDIO_PROFILES ";
const MAX_PROFILES = 200;

const SCRIPT = `
import json, os
from hermes_cli.profiles import list_profile_names, resolve_profile_env, get_active_profile
out = []
for name in list_profile_names():
    try:
        home = resolve_profile_env(name)
    except Exception:
        continue
    model = ""
    try:
        import yaml
        with open(os.path.join(home, "config.yaml"), encoding="utf-8-sig") as f:
            cfg = yaml.safe_load(f) or {}
        m = cfg.get("model")
        model = m.get("default") if isinstance(m, dict) else (m if isinstance(m, str) else "")
    except Exception:
        pass
    out.append({"name": name, "home": home, "model": model if isinstance(model, str) else ""})
print(${JSON.stringify(MARK)} + json.dumps({"profiles": out, "active": get_active_profile()}))
`;

/** The command line: Hermes's interpreter, its bootstrap + our script. Run
 *  it with Hermes's root as HERMES_HOME (not a profile's): the list is the root's. */
export function profilesCommand(rt: HermesRuntime): { command: string; args: string[] } {
  return { command: rt.command, args: [...rt.args, "-c", `${rt.bootstrap}\n${SCRIPT}`] };
}

export interface HermesProfile {
  name: string;
  /** The profile's Hermes home. */
  home: string;
  model?: string;
}

export interface ProfileList {
  profiles: HermesProfile[];
  /** Hermes's sticky default; "default" when none is set (or it is gone). */
  active: string;
}

/** Hermes's answer; undefined when missing or not understood. */
export function parseProfiles(stdout: string): ProfileList | undefined {
  const line = stdout
    .split(/\r?\n/)
    .reverse()
    .find((l) => l.startsWith(MARK));
  if (!line) return undefined;
  let data: unknown;
  try {
    data = JSON.parse(line.slice(MARK.length));
  } catch {
    return undefined;
  }
  if (!data || typeof data !== "object") return undefined;
  const { profiles, active } = data as { profiles?: unknown; active?: unknown };
  if (!Array.isArray(profiles)) return undefined;
  const out: HermesProfile[] = [];
  for (const p of profiles.slice(0, MAX_PROFILES)) {
    if (!p || typeof p !== "object") continue;
    const { name, home, model } = p as { name?: unknown; home?: unknown; model?: unknown };
    if (!isProfileName(name) || typeof home !== "string" || !home) continue;
    if (out.some((x) => x.name === name)) continue;
    const m = typeof model === "string" ? model.trim().slice(0, 120) : "";
    out.push({ name, home, ...(m ? { model: m } : {}) });
  }
  if (!out.some((p) => p.name === "default")) return undefined;
  const sticky = isProfileName(active) && out.some((p) => p.name === active) ? active : "default";
  return { profiles: out, active: sticky };
}
