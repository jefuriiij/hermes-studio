// Hermes profiles in the chat header (issue #3, mock boards 31A/B). Shared
// by the host and the webview: types, the name check, and the colour each
// profile gets. Pure.

/** Hermes's own rule (hermes_constants.PROFILE_ID_RE). */
const PROFILE_NAME = /^[a-z0-9][a-z0-9_-]{0,63}$/;

export function isProfileName(name: unknown): name is string {
  return typeof name === "string" && PROFILE_NAME.test(name);
}

export interface ProfileInfo {
  name: string;
  /** The profile's default model (config.yaml model.default), if set. */
  model?: string;
}

export interface ProfilesView {
  profiles: ProfileInfo[];
  /** The profile this folder uses now. */
  current: string;
  /** Hermes's own default (`hermes profile use`), for the CLI and other apps. */
  hermesDefault: string;
}

export type ProfileColor = "neutral" | "blue" | "purple" | "green" | "cyan" | "red";

// No yellow: that is Hermes's own gold (and warnings).
const PALETTE: readonly ProfileColor[] = ["blue", "purple", "green", "cyan", "red"];

/** A profile's colour (mock board 31A): "default" stays neutral; any other
 *  name always gets the same colour, from its letters. */
export function profileColor(name: string): ProfileColor {
  if (name === "default") return "neutral";
  let h = 0;
  for (const ch of name) h = (h * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  return PALETTE[h % PALETTE.length] ?? "blue";
}
