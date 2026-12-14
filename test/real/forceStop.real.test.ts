// A force stop of a REAL Hermes 1.0 (`hermes acp` is a viewer of its gateway),
// in the sandboxed home (see harness.ts): `hermes acp` starts the gateway as
// its own child; the force stop must end `hermes acp` and leave the gateway
// running (other windows chat in it). Hermes 0.2x has no gateway: skipped.
//
// Opt-in: HERMES_STUDIO_REAL=1, Windows only.

import type { ChildProcess } from "node:child_process";

import { afterAll, beforeAll, expect, it } from "vitest";

import { HermesClient } from "../../src/host/hermesClient";
import { isViewerHermes } from "../../src/logic/viewerPids";
import {
  alivePids,
  createHermesSandbox,
  descendantPids,
  type FakeModel,
  type HermesSandbox,
  RUN_REAL,
  startFakeModel,
  withoutGateway,
} from "./harness";

let fake: FakeModel;
let box: HermesSandbox;

beforeAll(async () => {
  if (!RUN_REAL) return;
  fake = await startFakeModel();
  box = createHermesSandbox({ fakeModel: fake, parentDir: process.env.HERMES_STUDIO_REAL_TMPDIR });
}, 60_000);

afterAll(async () => {
  box?.dispose();
  await fake?.close();
});

async function waitFor(what: string, cond: () => boolean, ms: number): Promise<void> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error(`timed out waiting for: ${what}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

it.skipIf(!RUN_REAL)(
  "force stop ends hermes acp and leaves Hermes's gateway running",
  async () => {
    const logs: string[] = [];
    const c = new HermesClient({
      command: box.command,
      args: box.args,
      cwd: box.cwd,
      env: box.env,
      log: (l) => logs.push(l),
      onStderrLine: () => undefined,
      onSessionUpdate: () => undefined,
      onPermissionRequest: async () => ({ outcome: { outcome: "cancelled" } }) as never,
      onExit: () => undefined,
    });
    const init = await c.start();
    if (!isViewerHermes(init.agentInfo?.version ?? undefined)) {
      await c.shutdown();
      return; // Hermes 0.2x: no gateway, the whole tree goes (integration tests)
    }
    await c.newSession(box.cwd);
    const root = c.pid as number;
    await waitFor("gateway started", () => box.gatewayPid() !== undefined, 30_000);
    const gateway = box.gatewayPid() as number;
    const tree = [root, ...descendantPids(root)];
    expect(tree).toContain(gateway); // the case this guards: the gateway is acp's child
    const own = withoutGateway(tree, box);

    // What shutdown does when Hermes ignores EOF: the force stop, directly.
    const priv = c as unknown as { child: ChildProcess; killTree(c: ChildProcess): Promise<void> };
    await new Promise((r) => setTimeout(r, 3000)); // the process table is read in the background
    await priv.killTree(priv.child);

    await waitFor("hermes acp gone", () => alivePids(own).length === 0, 5000);
    expect(alivePids([gateway])).toEqual([gateway]);
    expect(logs.some((l) => l.includes("not known"))).toBe(false);
  },
  120_000,
);
