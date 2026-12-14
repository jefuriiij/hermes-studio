import { describe, expect, it } from "vitest";

import { isViewerHermes, viewerPids } from "../src/logic/viewerPids";

describe("which processes a force stop may kill", () => {
  it("Hermes 1.0+ is a viewer of its gateway", () => {
    expect(isViewerHermes("1.0.3")).toBe(true);
    expect(isViewerHermes("2.1.0")).toBe(true);
    expect(isViewerHermes("0.22.7")).toBe(false);
    expect(isViewerHermes("")).toBe(false);
    expect(isViewerHermes(undefined)).toBe(false);
    expect(isViewerHermes("dev")).toBe(false);
  });

  // The tree a real `hermes acp` had on Hermes 1.0.3 (process ids made up).
  const rows = [
    { ProcessId: 10, ParentProcessId: 1, CommandLine: '"C:\\hermes\\bin\\hermes.exe" acp' },
    { ProcessId: 11, ParentProcessId: 10, CommandLine: "python.exe -I -c ... acp" },
    { ProcessId: 12, ParentProcessId: 11, CommandLine: "python.exe C:\\hermes\\main.py acp" },
    {
      ProcessId: 13,
      ParentProcessId: 12,
      CommandLine: "python.exe C:\\hermes\\hermes_cli\\main.py gateway run --quiet --idle-exit",
    },
    { ProcessId: 14, ParentProcessId: 13, CommandLine: "node mcp-server.js" },
    { ProcessId: 15, ParentProcessId: 12, CommandLine: null },
    { ProcessId: 20, ParentProcessId: 1, CommandLine: "code.exe" },
  ];

  it("keeps hermes acp's own processes and leaves the gateway subtree", () => {
    expect(viewerPids(rows, 10)).toEqual([10, 11, 12, 15]);
  });

  it("a cyclic table (recycled pids) still ends", () => {
    const cyclic = [
      { ProcessId: 10, ParentProcessId: 11 },
      { ProcessId: 11, ParentProcessId: 10 },
    ];
    expect(viewerPids(cyclic, 10)).toEqual([10, 11]);
  });
});
