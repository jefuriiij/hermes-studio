import { describe, expect, it } from "vitest";

import { parseContextReport } from "../src/logic/contextInfo";
import { isWebviewToHost } from "../src/shared/protocol";

// Built line by line as Hermes 0.21.5's acp_adapter/commands.py _cmd_context does.
const REPORT = [
  "Conversation: 14 messages",
  "  user: 6, assistant: 6, tool: 2, system: 0",
  "Model: claude-opus-5-5",
  "Provider: anthropic",
  "Context usage: ~29,123 / 1,000,000 tokens (2.9%)",
  "Compression: ~770,877 tokens until threshold (~800,000, 80%).",
  "Tip: run /compress to compress manually before the threshold.",
].join("\n");

describe("parseContextReport", () => {
  it("reads the counts, the model, the total and the compression point", () => {
    expect(parseContextReport(REPORT)).toEqual({
      messages: 14,
      byRole: { user: 6, assistant: 6, tool: 2 },
      model: "claude-opus-5-5",
      used: 29_123,
      size: 1_000_000,
      threshold: 800_000,
      thresholdPct: 80,
      compressIn: 770_877,
      autoCompress: true,
    });
  });

  it("an empty conversation", () => {
    const text = [
      "Conversation is empty (no messages yet).",
      "  user: 0, assistant: 0, tool: 0, system: 0",
      "Model: gpt-6-astra",
      "Provider: openai-codex",
      "Compression threshold: ~320,000 tokens",
      "Tip: run /compress to compress manually before the threshold.",
    ].join("\n");
    expect(parseContextReport(text)).toMatchObject({
      messages: 0,
      model: "gpt-6-astra",
      threshold: 320_000,
      autoCompress: true,
    });
  });

  it("compression due now, and automatic compression switched off", () => {
    const due = REPORT.replace(
      /Compression: .*/,
      "Compression: due now (threshold ~800,000, 80%). Run /compress.",
    ).replace(
      /Tip: .*/,
      "Auto-compaction is disabled (compression.enabled: false); /compress still compresses manually.",
    );
    const info = parseContextReport(due);
    expect(info).toMatchObject({ compressDue: true, thresholdPct: 80, autoCompress: false });
    expect(info?.compressIn).toBeUndefined();
  });

  it("works out the percent when Hermes gives only the threshold", () => {
    const text = REPORT.replace(
      /Compression: .*/,
      "Compression: ~770,877 tokens until threshold (~500,000).",
    );
    expect(parseContextReport(text)?.thresholdPct).toBe(50);
  });

  it("gives nothing for text that is not the report", () => {
    expect(parseContextReport("Unknown command")).toBeUndefined();
    expect(parseContextReport("")).toBeUndefined();
  });
});

describe("isWebviewToHost: the context pop-up", () => {
  it("takes the report request and Compress now", () => {
    expect(isWebviewToHost({ type: "contextInfo" })).toBe(true);
    expect(isWebviewToHost({ type: "compress" })).toBe(true);
  });
});

// Hermes 1.0.3's gateway `/context` (gateway/slash_commands_status.py), as the
// real hermes.exe printed it, then in the locales it ships (by shape, not words).
const GATEWAY_EN = [
  "🧠 **Context Window**",
  "",
  "Model: `fixture-model`",
  "Window: 128,000 tokens",
  "In use: 50 / 128,000 (0%)",
  "░░░░░░░░░░░░░░░░░░░░░░░░",
  "Headroom to limit: 127,950 tokens",
  "",
  "Auto-compresses at: 96,000 (75%) — 95,950 to go",
  "Compressions this session: 0",
  "",
  "Session totals (cumulative across 1 API calls)",
  "Input 50 · Output 20 · Reasoning 0",
  "Total billed: 70",
  "",
  "Estimated usage by category",
  "■ System prompt ~      932 tokens ~  0.7%",
  "▨ Conversation  ~      106 tokens ~  0.1%",
  "· Free space    ~  126,962 tokens ~ 99.2%",
  "",
  "Context window: 70 / 128,000 tokens (0%)",
].join("\n");

describe("Hermes 1.0's /context", () => {
  it("reads the gauge, the model and the threshold", () => {
    expect(parseContextReport(GATEWAY_EN)).toEqual({
      autoCompress: true,
      model: "fixture-model",
      used: 50,
      size: 128_000,
      threshold: 96_000,
      thresholdPct: 75,
      compressIn: 95_950,
    });
  });

  it("reads Russian by its shape, estimates (~) too", () => {
    const ru = [
      "🧠 **Контекстное окно**",
      "",
      "Модель: `claude-opus-5-5`",
      "Окно: 1,000,000 токенов",
      "Используется: ~412,300 / 1,000,000 (~41%)",
      "██████████░░░░░░░░░░░░░░",
      "Запас до лимита: ~587,700 токенов",
      "",
      "Автосжатие при: 800,000 (80%) — осталось ~387,700",
      "Сжатий за этот сеанс: 2",
    ].join("\n");
    expect(parseContextReport(ru)).toEqual({
      autoCompress: true,
      model: "claude-opus-5-5",
      used: 412_300,
      size: 1_000_000,
      threshold: 800_000,
      thresholdPct: 80,
      compressIn: 387_700,
    });
  });

  it("past the threshold (Japanese)", () => {
    const ja = [
      "🧠 **コンテキストウィンドウ**",
      "",
      "モデル: `gpt-5.5`",
      "ウィンドウ: 400,000 トークン",
      "使用中: 350,000 / 400,000 (88%)",
      "█████████████████████░░░",
      "上限までの余裕: 50,000 トークン",
      "",
      "⚠️ **自動圧縮のしきい値 (320,000、80%) を超えています**",
      "このセッションの圧縮回数: 0",
    ].join("\n");
    const info = parseContextReport(ja);
    expect(info?.compressDue).toBe(true);
    expect(info?.threshold).toBe(320_000);
    expect(info?.thresholdPct).toBe(80);
    expect(info?.compressIn).toBeUndefined();
  });

  it("before the first reply: the estimate and the message count", () => {
    const est = [
      "🧠 **Context Window**",
      "",
      "Estimated context: ~1,234 tokens across 3 messages",
    ].join("\n");
    expect(parseContextReport(est)).toEqual({ autoCompress: true, used: 1234, messages: 3 });
    const ja = [
      "🧠 **コンテキストウィンドウ**",
      "",
      "推定コンテキスト: ~1,234 トークン (3 件のメッセージ)",
    ].join("\n");
    expect(parseContextReport(ja)).toMatchObject({ used: 1234, messages: 3 });
  });

  it("no chat yet: not a report", () => {
    expect(
      parseContextReport("No context data available yet. Send a message to start a session."),
    ).toBe(undefined);
  });
});
