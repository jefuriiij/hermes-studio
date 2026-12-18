// Stop and start Hermes (issue #4): the messages, the status words, the
// composer's hint, and the stop/start lines in the transcript.

import { describe, expect, it } from "vitest";

import { type ChatItem, type ChatMeta, emptyModel } from "../src/shared/chat";
import { isWebviewToHost } from "../src/shared/protocol";
import { composerPlaceholder, describeConnection } from "../src/webview/lib/format";
import { buildRows } from "../src/webview/lib/rows";

describe("the webview's stop / start messages", () => {
  it("accepts the two actions and a boolean auto start, nothing else", () => {
    expect(isWebviewToHost({ type: "action", action: "stopHermes" })).toBe(true);
    expect(isWebviewToHost({ type: "action", action: "startHermes" })).toBe(true);
    expect(isWebviewToHost({ type: "action", action: "killGateway" })).toBe(false);
    expect(isWebviewToHost({ type: "setAutoStart", on: false })).toBe(true);
    expect(isWebviewToHost({ type: "setAutoStart", on: "false" })).toBe(false);
    expect(isWebviewToHost({ type: "setAutoStart" })).toBe(false);
  });
});

describe("the status pill and the composer when Hermes is off", () => {
  const meta = (patch: Partial<ChatMeta>): ChatMeta => ({ ...emptyModel().meta, ...patch });

  it("stopped by you is a quiet Stopped, with no fix button", () => {
    expect(describeConnection({ state: "off", at: 0 }, false)).toEqual({
      text: "Stopped",
      tone: "muted",
      buttons: [],
    });
  });

  it("the placeholder says a message starts Hermes", () => {
    expect(composerPlaceholder(meta({ connection: { state: "off", at: 0 } }))).toBe(
      "Send a message to start Hermes again",
    );
    expect(composerPlaceholder(meta({ connection: { state: "idle" } }), false)).toBe(
      "Send a message to start Hermes",
    );
    // Auto start on: Hermes is about to start, so the usual hint.
    expect(composerPlaceholder(meta({ connection: { state: "idle" } }), true)).toMatch(
      /^Ask Hermes/,
    );
  });
});

describe("stop / start lines in the transcript", () => {
  const user: ChatItem = { kind: "user", id: "u1", text: "hi", turn: 1 };
  const reply: ChatItem = { kind: "assistant", id: "a1", text: "hello", turn: 1 };
  const stopped: ChatItem = { kind: "marker", id: "m1", event: "stopped", at: 0, turn: 1 };

  it("keep the reply's footer above them", () => {
    const rows = buildRows([user, reply, stopped], { ends: true });
    expect(rows.map((r) => (r.kind === "item" ? r.item.id : r.kind))).toEqual([
      "u1",
      "a1",
      "end",
      "m1",
    ]);
  });

  it("are not Hermes speaking: no Hermes label of their own", () => {
    const rows = buildRows([user, stopped]);
    expect(rows.find((r) => r.key === "m1")).toMatchObject({ head: false });
  });
});
