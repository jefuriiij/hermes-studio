// Which processes a force stop may kill (Windows). Pure.
//
// Hermes 0.2x ran tools and MCP servers under `hermes acp`: the whole process
// tree had to go (taskkill /T). Hermes 1.0 runs chats in its gateway daemon and
// `hermes acp` is only a viewer; when no gateway runs yet, `hermes acp` starts
// one (`… gateway run --quiet --idle-exit`), detached but still its child by
// parent pid. That gateway is Hermes's own and other windows' chats run in it,
// so a force stop kills `hermes acp`'s own processes and never the gateway or
// anything below it.

export interface ProcessRow {
  ProcessId: number;
  ParentProcessId: number;
  CommandLine?: string | null;
}

/** Hermes 1.0 or newer: `hermes acp` is a viewer of the gateway. */
export function isViewerHermes(version: string | undefined): boolean {
  const major = Number(/^(\d+)\./.exec(version?.trim() ?? "")?.[1]);
  return Number.isInteger(major) && major >= 1;
}

const GATEWAY = /\bgateway\s+run\b/;

/** `root` and every process below it, except a gateway and its subtree. */
export function viewerPids(rows: readonly ProcessRow[], root: number): number[] {
  const children = new Map<number, ProcessRow[]>();
  for (const row of rows) {
    const list = children.get(row.ParentProcessId) ?? [];
    list.push(row);
    children.set(row.ParentProcessId, list);
  }
  const out = [root];
  // A recycled parent pid can make the table cyclic; `seen` keeps the walk finite.
  const seen = new Set<number>([root]);
  const queue = [root];
  while (queue.length > 0) {
    const pid = queue.shift() as number;
    for (const child of children.get(pid) ?? []) {
      if (seen.has(child.ProcessId)) continue;
      seen.add(child.ProcessId);
      if (GATEWAY.test(child.CommandLine ?? "")) continue;
      out.push(child.ProcessId);
      queue.push(child.ProcessId);
    }
  }
  return out;
}
