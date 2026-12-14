import { describe, expect, it } from "vitest";

import {
  cleanTerminalOutput,
  tailOutput,
  terminalLabel,
  terminalRun,
  terminalText,
} from "../src/logic/terminalOutput";
import { isWebviewToHost } from "../src/shared/protocol";

const ESC = "\u001b";

describe("terminal output as a person saw it", () => {
  it("drops colours, cursor moves and VS Code's own markers", () => {
    const raw =
      `${ESC}]633;C${ESC}\\` +
      `${ESC}[32m ✓${ESC}[39m test/money.test.ts ${ESC}[2m(12 tests)${ESC}[22m\r\n` +
      `${ESC}[31m ✗${ESC}[39m test/date.test.ts\r\n` +
      `${ESC}]0;npm test\u0007${ESC}[?25h${ESC}(B${ESC}[K` +
      `${ESC}]633;D;1${ESC}\\`;
    expect(cleanTerminalOutput(raw)).toBe(" ✓ test/money.test.ts (12 tests)\n ✗ test/date.test.ts");
  });

  it("a line rewritten in place keeps what it showed last", () => {
    expect(cleanTerminalOutput("Downloading 10%\rDownloading 55%\rDone           \nnext")).toBe(
      "Done\nnext",
    );
    // A shorter rewrite leaves the end of the longer one, as a terminal does.
    expect(cleanTerminalOutput("abcdef\rXY")).toBe("XYcdef");
    // A backspace moves left; the next character overwrites, as on screen.
    expect(cleanTerminalOutput("abc\b\bX")).toBe("aXc");
  });

  it("trims empty lines around it and spaces at line ends", () => {
    expect(cleanTerminalOutput("\n\n  hello   \r\n\r\nworld\t\n\n")).toBe("  hello\n\nworld");
  });
});

describe("cleaning stays fast on hostile output (400 KB, the most kept)", () => {
  const fast = (raw: string) => {
    const t0 = performance.now();
    cleanTerminalOutput(raw);
    return performance.now() - t0;
  };
  it("a line rewritten 200,000 times over a long first write", () => {
    expect(fast(`${"x".repeat(200_000)}${"\ry".repeat(100_000)}`)).toBeLessThan(1000);
  });
  it("a long run of spaces, backspaces, and empty lines", () => {
    expect(fast(`${" ".repeat(399_999)}x`)).toBeLessThan(1000);
    expect(fast("\b".repeat(400_000))).toBeLessThan(1000);
    expect(fast("\n".repeat(400_000))).toBeLessThan(1000);
  });
  it("cutting a huge output to its end", () => {
    const t0 = performance.now();
    tailOutput(Array.from({ length: 200 }, () => "z".repeat(2000)).join("\n"));
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});

describe("keeping the end", () => {
  it("keeps the last 200 lines and counts the rest", () => {
    const text = Array.from({ length: 250 }, (_, i) => `line ${i + 1}`).join("\n");
    const { output, cut } = tailOutput(text);
    expect(cut).toBe(50);
    expect(output.split("\n")).toHaveLength(200);
    expect(output.startsWith("line 51\n")).toBe(true);
    expect(output.endsWith("line 250")).toBe(true);
  });

  it("drops whole lines from the top to fit the character limit", () => {
    const { output, cut } = tailOutput("a".repeat(30) + "\n" + "b".repeat(30) + "\nccc", 200, 40);
    expect(output).toBe(`${"b".repeat(30)}\nccc`);
    expect(cut).toBe(1);
  });

  it("one line longer than the limit keeps its end", () => {
    expect(tailOutput("x".repeat(10) + "END", 200, 5)).toEqual({
      output: "x.END".replace(".", "x"),
      cut: 0,
    });
  });

  it("no output", () => {
    expect(tailOutput("")).toEqual({ output: "", cut: 0 });
  });
});

describe("what Hermes gets", () => {
  it("names the terminal, the command and the exit code, then the output", () => {
    const run = terminalRun("pwsh", "npm test", " ✗ formats a date\r\n", 1);
    expect(terminalText(run)).toBe(
      '[The user ran this in the VS Code terminal "pwsh": npm test (exit code 1).]\n```text\n ✗ formats a date\n```',
    );
  });

  it("says how much was left out, and when the exit code is unknown", () => {
    const raw = Array.from({ length: 205 }, (_, i) => `l${i}`).join("\n");
    const text = terminalText(terminalRun("bash", "make", raw, undefined));
    expect(text.split("\n")[0]).toBe(
      '[The user ran this in the VS Code terminal "bash": make (exit code unknown). The first 5 lines of its output are left out.]',
    );
  });

  it("output with a code fence cannot close the block", () => {
    const text = terminalText(terminalRun("pwsh", "cat README.md", "```js\nx\n```", 0));
    expect(text).toContain("\n````text\n```js\nx\n```\n````");
  });

  it("a command over several lines goes in its own block", () => {
    const text = terminalText(terminalRun("pwsh", "git commit -m 'a\nb'", "ok", 0));
    expect(
      text.startsWith(
        '[The user ran this in the VS Code terminal "pwsh": the command below (exit code 0).]\n```\n',
      ),
    ).toBe(true);
  });

  it("the chip's label is the command's first line, short", () => {
    expect(terminalLabel(terminalRun("pwsh", "npm test", "", 0))).toBe("npm test");
    const long = terminalRun("pwsh", `npx vitest run ${"test/a.test.ts ".repeat(8)}`, "", 0);
    expect(terminalLabel(long)).toHaveLength(40);
    expect(terminalLabel(long).endsWith("…")).toBe(true);
  });

  it("the webview may ask for it", () => {
    expect(isWebviewToHost({ type: "addContext", kind: "terminal" })).toBe(true);
  });
});
