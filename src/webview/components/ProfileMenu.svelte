<script lang="ts">
  // The folder's Hermes profile (issue #3, mock board 31A): every profile with
  // its model and colour; picking another starts Hermes again in it, as a new
  // chat. Not while Hermes works: a reply would be cut off.
  import { profileColor, type ProfilesView } from "$shared/profiles";
  import { chat } from "$lib/chat.svelte";
  import { stepIndex } from "$lib/models";
  import { outsideClick } from "$lib/outside";

  let {
    view,
    folder,
    busy,
    onclose,
  }: {
    view: ProfilesView;
    folder: string;
    busy: boolean;
    onclose: (why: "pick" | "escape" | "outside") => void;
  } = $props();

  let items: HTMLElement[] = $state([]);

  function pick(name: string): void {
    if (name !== view.current && !busy) chat.setProfile(name);
    onclose("pick");
  }

  function onkeydown(e: KeyboardEvent): void {
    const i = items.indexOf(document.activeElement as HTMLElement);
    switch (e.key) {
      case "ArrowDown":
      case "ArrowUp":
        e.preventDefault();
        items[stepIndex(i, e.key === "ArrowDown" ? 1 : -1, view.profiles.length)]?.focus();
        break;
      case "Home":
      case "End":
        e.preventDefault();
        items[e.key === "Home" ? 0 : view.profiles.length - 1]?.focus();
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
</script>

<div
  role="menu"
  tabindex="-1"
  aria-label="Hermes profile for {folder}"
  class="absolute top-full left-3 z-20 mt-1 flex w-80 max-w-[calc(100vw-24px)] flex-col gap-0.5 rounded-[10px] border border-widget-border bg-widget p-1.5 shadow-lg shadow-shadow"
  {onkeydown}
  {@attach outsideClick(() => onclose("outside"))}
  {@attach () => {
    queueMicrotask(() => {
      const at = view.profiles.findIndex((p) => p.name === view.current);
      items[Math.max(0, at)]?.focus();
    });
  }}
>
  <div class="truncate px-2 pt-1 pb-1 text-[11px] font-semibold tracking-wider text-muted uppercase">
    Hermes profile for {folder}
  </div>
  {#each view.profiles as p, i (p.name)}
    {@const on = p.name === view.current}
    <button
      bind:this={items[i]}
      type="button"
      role="menuitemradio"
      aria-checked={on}
      aria-disabled={busy && !on}
      class={[
        "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left outline-none",
        on ? "bg-selected text-selected-fg" : "hover:bg-hover focus-visible:bg-selected focus-visible:text-selected-fg",
        busy && !on ? "cursor-default opacity-50" : "cursor-pointer",
      ]}
      title={on
        ? `${folder} uses ${p.name}`
        : busy
          ? "Wait until Hermes is done"
          : `Switch ${folder} to ${p.name} (a new chat)`}
      onclick={() => pick(p.name)}
    >
      <span class="flex w-3.5 shrink-0 justify-center" aria-hidden="true">
        {#if on}
          <svg class="size-3.5" viewBox="0 0 16 16">
            <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        {/if}
      </span>
      <span class={["profile-dot", `p-${profileColor(p.name)}`]} aria-hidden="true"></span>
      <span class="shrink-0">{p.name}</span>
      {#if p.name === view.hermesDefault}
        <span class="shrink-0 rounded border border-widget-border px-1 text-[10.5px] leading-4 text-muted">Hermes default</span>
      {/if}
      <span class="flex-1"></span>
      {#if p.model}
        <span class="min-w-0 truncate text-small opacity-70">{p.model}</span>
      {/if}
    </button>
  {/each}
  {#if busy}
    <div class="px-2 pt-0.5 text-small text-warning">Hermes is working. Switch when it is done, or stop it first.</div>
  {/if}
  <div class="mx-1 mt-1 border-t border-widget-border px-1 pt-1.5 pb-0.5 text-small leading-snug text-muted">
    Switching starts a new chat in that profile: its own skills, memory and sessions. {folder} remembers it. The Hermes
    CLI and the desktop app keep using {view.hermesDefault}.
  </div>
</div>
