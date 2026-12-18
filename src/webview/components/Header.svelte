<script lang="ts">
  import type { ChatMeta } from "$shared/chat";
  import { chat } from "$lib/chat.svelte";
  import { describeConnection, type Tone } from "$lib/format";
  import { post } from "$lib/vscode";
  import { profileColor } from "$shared/profiles";
  import HermesMenu from "./HermesMenu.svelte";
  import ProfileMenu from "./ProfileMenu.svelte";

  /** `waiting`: an approval card is waiting for the user. */
  let { meta, waiting = false }: { meta: ChatMeta; waiting?: boolean } = $props();

  const view = $derived(describeConnection(meta.connection, meta.busy));

  const statusTitle = $derived.by(() => {
    const parts: string[] = [];
    if (meta.connection.state === "starting" && meta.connection.detail) {
      parts.push(meta.connection.detail);
    }
    if (meta.agentVersion) parts.push(`Hermes ${meta.agentVersion}`);
    return parts.join(" · ") || undefined;
  });

  // The folder's Hermes profile (issue #3, mock board 31A): shown only with
  // two profiles or more, so one-profile setups look as they always did.
  const profiles = $derived(chat.profiles && chat.profiles.profiles.length > 1 ? chat.profiles : null);
  /** A reply runs, here or in the background: switching or stopping ends it. */
  const profileBusy = $derived(
    meta.busy || chat.background.some((b) => b.state === "working" || b.state === "waiting"),
  );

  // The status pill (issue #4, mock board 32A). Waiting on an approval
  // overrides Working: Hermes is blocked on YOU.
  const needsYou = $derived(waiting && meta.busy);
  const pillTone = $derived<Tone>(needsYou ? "warn" : view.tone);
  const pillText = $derived(needsYou ? "Needs you" : view.text);
  const running = $derived(meta.connection.state === "ready" || meta.connection.state === "starting");
  /** Not started, or stopped by you: a hollow dot. */
  const hollow = $derived(meta.connection.state === "off" || meta.connection.state === "idle");
  /** No power button where a fix comes first: those states have their own button. */
  const power = $derived(!["noFolder", "notFound", "setupNeeded"].includes(meta.connection.state));
  const powerLabel = $derived(
    running ? (profileBusy ? "Stop Hermes (ends the reply in progress)" : "Stop Hermes") : "Start Hermes",
  );
  let statusOpen = $state(false);
  let statusBtn: HTMLButtonElement | undefined = $state();
  function closeStatus(why: "pick" | "escape" | "outside"): void {
    statusOpen = false;
    if (why === "escape") statusBtn?.focus();
  }
  let profileOpen = $state(false);
  let profileBtn: HTMLButtonElement | undefined = $state();
  function closeProfile(why: "pick" | "escape" | "outside"): void {
    profileOpen = false;
    if (why === "escape") profileBtn?.focus();
  }
</script>

<header class="relative shrink-0 border-b border-border px-4 py-2.5">
  <div class="flex min-w-0 items-center gap-2.5">
    {#if profiles}
      <!-- With profiles the folder line holds the profile pill: a button
           cannot sit inside the title's button, so only the title opens the
           sessions here. -->
      <div class="flex min-w-0 flex-1 flex-col">
        <button
          type="button"
          class="-mx-1.5 -my-1 flex max-w-full min-w-0 cursor-pointer items-center gap-1 self-start rounded-md px-1.5 py-1 text-left hover:bg-hover"
          title={meta.title ? `${meta.title} — show sessions` : "Show sessions"}
          aria-label="Show sessions in this folder"
          aria-haspopup="dialog"
          aria-expanded={chat.sessionsOpen}
          data-menu-trigger
          onclick={() => chat.toggleSessions()}
        >
          <span class="truncate font-semibold">{meta.title ?? "New chat"}</span>
          <svg class="size-3.5 shrink-0 text-muted" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
        <span class="mt-0.5 flex min-w-0 items-center gap-1 text-small text-muted">
          <span class="truncate">{meta.folder ?? "No folder open"}</span>
          <span aria-hidden="true">·</span>
          <button
            bind:this={profileBtn}
            type="button"
            class={["profile-pill", `p-${profileColor(profiles.current)}`]}
            aria-haspopup="menu"
            aria-expanded={profileOpen}
            aria-label="Hermes profile: {profiles.current}. Change it"
            title="The Hermes profile this folder uses"
            data-menu-trigger
            onclick={() => (profileOpen = !profileOpen)}
          >
            <svg class="size-3 shrink-0" viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="8" cy="5.5" r="2.5" fill="none" stroke="currentColor" stroke-width="1.3" />
              <path d="M3 13.5c.6-2.6 2.6-4 5-4s4.4 1.4 5 4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
            </svg>
            <span class="truncate">{profiles.current}</span>
            <svg class="size-2.5 shrink-0" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
        </span>
      </div>
    {:else}
      <!-- The title is also the way to the other sessions of this folder. -->
      <button
        type="button"
        class="-mx-1.5 -my-1 flex min-w-0 flex-1 cursor-pointer flex-col rounded-md px-1.5 py-1 text-left hover:bg-hover"
        title={meta.title ? `${meta.title} — show sessions` : "Show sessions"}
        aria-label="Show sessions in this folder"
        aria-haspopup="dialog"
        aria-expanded={chat.sessionsOpen}
        data-menu-trigger
        onclick={() => chat.toggleSessions()}
      >
        <span class="flex max-w-full min-w-0 items-center gap-1">
          <span class="truncate font-semibold">{meta.title ?? "New chat"}</span>
          <svg class="size-3.5 shrink-0 text-muted" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </span>
        <!-- Before the first `init` the folder is simply not known yet: say
             "No folder open" only when the host says so. -->
        {#if meta.folder || meta.connection.state === "noFolder"}
          <span class="truncate text-small text-muted">{meta.folder ?? "No folder open"}</span>
        {/if}
      </button>
    {/if}
    <!-- The words open the menu; the power button stops or starts Hermes. -->
    <span class={["status-pill", `s-${pillTone}`]}>
      <button
        bind:this={statusBtn}
        type="button"
        class="status-main"
        aria-haspopup="menu"
        aria-expanded={statusOpen}
        aria-label="Hermes: {pillText}"
        title={statusTitle ?? "Hermes for this window"}
        data-menu-trigger
        onclick={() => (statusOpen = !statusOpen)}
      >
        <span
          class={["status-dot", hollow && "is-hollow", (pillTone === "busy" || needsYou) && "animate-pulse"]}
          aria-hidden="true"
        ></span>
        <span role="status">{pillText}</span>
        <svg class="size-2.5 shrink-0" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      {#if power}
        <button
          type="button"
          class={["status-power", running ? "is-stop" : "is-start"]}
          aria-label={powerLabel}
          title={powerLabel}
          onclick={() => (running ? chat.stopHermes() : chat.startHermes())}
        >
          <svg class="size-3" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M8 2.2v5.3M4.6 4.4a5 5 0 1 0 6.8 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
          </svg>
        </button>
      {/if}
    </span>
  </div>

  {#if statusOpen}
    <HermesMenu {meta} busy={profileBusy} onclose={closeStatus} />
  {/if}

  {#if profiles && profileOpen}
    <ProfileMenu view={profiles} folder={meta.folder ?? "this folder"} busy={profileBusy} onclose={closeProfile} />
  {/if}

  {#if view.message || view.buttons.length > 0}
    <div class="mt-2 flex flex-col gap-1.5">
      {#if view.message}
        <p class="line-clamp-3 text-small wrap-break-word text-muted" title={view.message}>
          {view.message}
        </p>
      {/if}
      {#if view.buttons.length > 0}
        <div class="flex flex-wrap gap-1.5">
          {#each view.buttons as b (b.action)}
            <button
              type="button"
              class={["btn", b.primary ? "btn-primary" : "btn-secondary"]}
              onclick={() => post({ type: "action", action: b.action })}
            >
              {b.label}
            </button>
          {/each}
        </div>
      {/if}
    </div>
  {/if}
</header>
