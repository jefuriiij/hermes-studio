// What Hermes's `/context` says, for the context pop-up. Pure.
//
// In `hermes acp` (0.21.5) `/context` is a LOCAL command
// (acp_adapter/commands.py `_cmd_context`): no model call, no tokens, and not
// added to the conversation. Its reply, one line each:
//   Conversation: 14 messages            | Conversation is empty (no messages yet).
//     user: 6, assistant: 6, tool: 2, system: 0
//   Model: claude-opus-5-5
//   Provider: anthropic
//   Context usage: ~29,123 / 1,000,000 tokens (2.9%)
//   Compression: ~770,877 tokens until threshold (~800,000, 80%).
//                | Compression: due now (threshold ~800,000, 80%). Run /compress.
//   Tip: run /compress …                 | Auto-compaction is disabled (compression.enabled: false); …
// Hermes gives one total: there is no split by system prompt, tools or memory.
//
// Hermes 1.0 runs `/context` in its gateway (gateway/slash_commands_status.py)
// and words it in the user's language (locales/<lang>.yaml, gateway.context),
// so that reply is read by its shape, never its words. Numbers are always
// `{n:,}`; "~" marks an estimate. English:
//   🧠 **Context Window**
//   Model: `claude-opus-5-5`
//   Window: 1,000,000 tokens
//   In use: 29,123 / 1,000,000 (3%)       (also "~29,123 / … (~3%)")
//   ████░░░…
//   Headroom to limit: 970,877 tokens
//   Auto-compresses at: 800,000 (80%) — 770,877 to go
//              | ⚠️ **Over auto-compression threshold (800,000, 80%)**
//   Compressions this session: 0
//   … then token totals and an estimate per category.
// Before the first reply only an estimate:
//   🧠 **Context Window**
//   Estimated context: ~1,234 tokens across 3 messages
// With no chat yet, one line with no number (gateway.context.no_data).

import type { ContextInfo } from "../shared/protocol";

const num = (s: string | undefined): number | undefined => {
  if (!s) return undefined;
  const n = Number(s.replace(/,/g, ""));
  return Number.isFinite(n) ? n : undefined;
};

const N = "([\\d,]+)";

/** Hermes 1.0's `/context`, by shape (any language). */
function parseGateway(text: string): ContextInfo {
  const info: ContextInfo = { autoCompress: true };
  const model = /`([^`\n]+)`/.exec(text)?.[1]?.trim();
  if (model) info.model = model.slice(0, 120);

  const inUse = new RegExp(`~?${N} / ${N} \\(~?(\\d+)%\\)`).exec(text);
  if (inUse) {
    const used = num(inUse[1]);
    const size = num(inUse[2]);
    if (used !== undefined) info.used = used;
    if (size !== undefined && size > 0) info.size = size;
  }

  // "**… (800,000, 80%)**" (Japanese: "800,000、80%"): over the threshold.
  const over = new RegExp(`\\*\\*[^*\\n]*\\(${N}[,、]\\s*(\\d+)%\\)[^*\\n]*\\*\\*`).exec(text);
  // "800,000 (80%) — 770,877 to go" (the words around to_go vary).
  const until = new RegExp(`${N} \\((\\d+)%\\)[ \\t]*\\S+[^\\d\\n~]*~?${N}`).exec(text);
  if (over) {
    info.compressDue = true;
    setThreshold(info, num(over[1]), num(over[2]));
  } else if (until) {
    setThreshold(info, num(until[1]), num(until[2]));
    info.compressIn = num(until[3]);
  }

  if (!inUse) {
    // The estimate before the first reply: "~1,234 tokens across 3 messages".
    const line = text.split(/\r?\n/).find((l) => new RegExp(`~${N}`).test(l));
    if (line) {
      const used = num(new RegExp(`~${N}`).exec(line)?.[1]);
      if (used !== undefined) info.used = used;
      const counts = [...line.replace(new RegExp(`~${N}`), "").matchAll(/(\d[\d,]*)/g)];
      const messages = num(counts.at(-1)?.[1]);
      if (messages !== undefined) info.messages = messages;
    }
  }
  return info;
}

/** undefined: not a report (Hermes 1.0 with no chat yet says so in words
 *  only; the pop-up then shows the ring's numbers). */
export function parseContextReport(text: string): ContextInfo | undefined {
  if (text.includes("🧠")) return parseGateway(text);
  if (!/Conversation/.test(text)) return undefined;
  const info: ContextInfo = { messages: 0, autoCompress: true };

  const conv = /Conversation: ([\d,]+) messages?/.exec(text);
  if (conv) info.messages = num(conv[1]) ?? 0;
  const roles = /user: (\d+), assistant: (\d+), tool: (\d+)/.exec(text);
  if (roles) {
    info.byRole = { user: Number(roles[1]), assistant: Number(roles[2]), tool: Number(roles[3]) };
  }
  const model = /^Model: (.+)$/m.exec(text)?.[1]?.trim();
  if (model) info.model = model.slice(0, 120);

  const usage = /Context usage: ~([\d,]+)(?: \/ ([\d,]+))? tokens/.exec(text);
  const used = num(usage?.[1]);
  const size = num(usage?.[2]);
  if (used !== undefined) info.used = used;
  if (size !== undefined && size > 0) info.size = size;

  const due = /Compression: due now \(threshold ~([\d,]+)(?:, (\d+)%)?\)/.exec(text);
  const until = /Compression: ~([\d,]+) tokens until threshold \(~([\d,]+)(?:, (\d+)%)?\)/.exec(
    text,
  );
  const bare = /Compression threshold: ~([\d,]+) tokens/.exec(text);
  if (due) {
    info.compressDue = true;
    setThreshold(info, num(due[1]), num(due[2]));
  } else if (until) {
    info.compressIn = num(until[1]);
    setThreshold(info, num(until[2]), num(until[3]));
  } else if (bare) {
    setThreshold(info, num(bare[1]), undefined);
  }
  if (/Auto-compaction is disabled/.test(text)) info.autoCompress = false;
  return info;
}

function setThreshold(
  info: ContextInfo,
  tokens: number | undefined,
  pct: number | undefined,
): void {
  if (tokens !== undefined) info.threshold = tokens;
  if (pct !== undefined) info.thresholdPct = pct;
  else if (tokens !== undefined && info.size)
    info.thresholdPct = Math.round((tokens / info.size) * 100);
}
