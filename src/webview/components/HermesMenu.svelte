<script lang="ts">
  // The status pill's menu (issue #4, mock board 32A): which Hermes runs and
  // since when, Stop / Start / Restart, the log, and the auto start setting.
  // Stop ends Hermes for this window only: the gateway stays (the desktop app
  // and the bots use it), so the note says so.
  import type { ChatMeta } from "$shared/chat";
  import { chat } from "$lib/chat.svelte";
  import { clock } from "$lib/format";
  import { stepIndex } from "$lib/models";
  import { outsideClick } from "$lib/outside";
  import { post } from "$lib/vscode";
  import HermesMark from "./HermesMark.svelte";

  let {
    meta,
    busy,
    onclose,
  }: {
    meta: ChatMeta;
    /** A reply runs, here or in the background: Stop ends it. */
    busy: boolean;
    onclose: (why: "pick" | "escape" | "outside") => void;
  } = $props();

  const c = $derived(meta.connection);
  const running = $derived(c.state === "ready" || c.state === "starting");
  const folder = $derived(meta.folder ?? "this folder");

  const sub = $derived.by(() => {
    switch (c.state) {
      case "ready":
        return meta.startedAt ? `Running for ${folder} since ${clock(meta.startedAt)}` : `Running for ${folder}`;
      case "starting":
        return "Starting…";
      case "off":
        return `Stopped at ${clock(c.at)}`;
      case "idle":
        return chat.autoStart ? "Not started yet" : "Not started: auto start is off";
      case "stopped":
        return "Stopped unexpectedly";
      case "error":
        return "Did not start";
      default:
        return "Not running";
    }
  });

  /** Start picks the stopped chat up again; anything else starts a new one. */
  const startHint = $derived(c.state === "off" && chat.model.items.length > 0 ? "same chat" : "new chat");

  let items: HTMLElement[] = $state([]);
  const live = $derived(items.filter(Boolean));

  function run(f: () => void): void {
    f();
    onclose("pick");
  }

  function onkeydown(e: KeyboardEvent): void {
    const i = live.indexOf(document.activeElement as HTMLElement);
    switch (e.key) {
      case "ArrowDown":
      case "ArrowUp":
        e.preventDefault();
        live[stepIndex(i, e.key === "ArrowDown" ? 1 : -1, live.length)]?.focus();
        break;
      case "Home":
      case "End":
        e.preventDefault();
        live[e.key === "Home" ? 0 : live.length - 1]?.focus();
        break;
      case "Escape":
        e.preventDefault();
        e.stopPropagation(); // not the composer's Esc-to-stop
        onclose("escape");
        break;
      case "Tab":
        onclose("outside");
        break;
    }
  }

  const row =
    "flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-left outline-none hover:bg-hover focus-visible:bg-selected focus-visible:text-selected-fg";
</script>

<div
  role="menu"
  tabindex="-1"
  aria-label="Hermes for this window"
  class="absolute top-full right-3 z-20 mt-1 flex w-72 max-w-[calc(100vw-24px)] flex-col gap-0.5 rounded-[10px] border border-widget-border bg-widget p-1.5 shadow-lg shadow-shadow"
  {onkeydown}
  {@attach outsideClick(() => onclose("outside"))}
  {@attach () => {
    queueMicrotask(() => live[0]?.focus());
  }}
>
  <div class="flex items-center gap-2.5 px-2 pt-1.5 pb-2">
    <HermesMark size={28} />
    <div class="flex min-w-0 flex-col">
      <span class="font-semibold text-fg">{meta.agentVersion ? `Hermes ${meta.agentVersion}` : "Hermes"}</span>
      <span class="truncate text-small text-muted">{sub}</span>
    </div>
  </div>
  {#if busy && running}
    <div class="mx-1 mb-1 rounded-md bg-warning/10 px-2 py-1 text-small text-warning">
      A reply is in progress. Stopping ends it.
    </div>
  {/if}
  <div class="mx-1 mb-1 border-t border-widget-border" aria-hidden="true"></div>

  {#if running}
    <button bind:this={items[0]} type="button" role="menuitem" class={row} onclick={() => run(() => chat.stopHermes())}>
      <svg class="size-3.5 shrink-0 text-error" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M8 2.2v5.3M4.6 4.4a5 5 0 1 0 6.8 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
      </svg>
      <span>Stop Hermes</span>
    </button>
    <button
      bind:this={items[1]}
      type="button"
      role="menuitem"
      class={row}
      onclick={() => run(() => post({ type: "action", action: "restart" }))}
    >
      <svg class="size-3.5 shrink-0" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M12.8 8a4.8 4.8 0 1 1-1.4-3.4M12 2.5v2.6H9.4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <span>Restart Hermes</span>
      <span class="ml-auto text-small text-muted">new chat</span>
    </button>
  {:else}
    <button bind:this={items[0]} type="button" role="menuitem" class={row} onclick={() => run(() => chat.startHermes())}>
      <svg class="size-3.5 shrink-0 text-success" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M5 3.2v9.6l7.4-4.8z" fill="currentColor" />
      </svg>
      <span>Start Hermes</span>
      <span class="ml-auto text-small text-muted">{startHint}</span>
    </button>
  {/if}
  <button
    bind:this={items[2]}
    type="button"
    role="menuitem"
    class={row}
    onclick={() => run(() => post({ type: "action", action: "showLog" }))}
  >
    <svg class="size-3.5 shrink-0" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3 4h10M3 8h10M3 12h6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
    </svg>
    <span>Show log</span>
  </button>

  <div class="mx-1 my-1 border-t border-widget-border" aria-hidden="true"></div>
  <!-- A setting, not a command: the menu stays open so the switch is seen to move. -->
  <button
    bind:this={items[3]}
    type="button"
    role="menuitemcheckbox"
    aria-checked={chat.autoStart}
    class={row}
    onclick={() => chat.setAutoStart(!chat.autoStart)}
  >
    <span class="flex-1">Start when the chat opens</span>
    <span class={["switch", chat.autoStart && "is-on"]} aria-hidden="true"></span>
  </button>
  {#if running}
    <div class="px-2 pt-0.5 pb-1 text-small leading-snug text-muted">
      <span class="block">Stop ends Hermes for this window only.</span>
      <span class="block">The Hermes app and your bots keep running.</span>
    </div>
  {/if}
</div>
