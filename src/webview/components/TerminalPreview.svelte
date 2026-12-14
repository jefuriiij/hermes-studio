<script lang="ts">
  // What a Terminal chip sends (mock board 30B): the command, the terminal,
  // the exit code and the output, exactly the text Hermes gets.
  import type { TerminalRun } from "$shared/protocol";
  import { outsideClick } from "$lib/outside";
  import ContextIcon from "./ContextIcon.svelte";

  let { run, onclose }: { run: TerminalRun; onclose: (why: "pick" | "escape" | "outside") => void } =
    $props();

  const failed = $derived(run.exitCode !== undefined && run.exitCode !== 0);
  const code = $derived(run.exitCode === undefined ? "exit code unknown" : `exit code ${run.exitCode}`);
  const firstLine = $derived(run.command.split(/\r?\n/)[0] ?? "");

  function onkeydown(e: KeyboardEvent): void {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation(); // not the composer's Esc-to-stop
      onclose("escape");
    }
  }
</script>

<div
  role="dialog"
  tabindex="-1"
  aria-label="Terminal output that goes with the message"
  class="absolute right-0 bottom-full left-0 z-10 mb-1.5 flex flex-col gap-2 rounded-[10px] border border-widget-border bg-widget px-3 py-2.5 shadow-lg shadow-shadow outline-none"
  {onkeydown}
  {@attach outsideClick(() => onclose("outside"))}
  {@attach (el) => {
    queueMicrotask(() => el.focus());
  }}
>
  <div class="flex min-w-0 items-center gap-2">
    <ContextIcon kind="terminal" class="size-3.5 opacity-75" />
    <span class="min-w-0 truncate font-mono text-small text-fg" title={run.command}>{firstLine}</span>
    <span class="shrink-0 text-small text-muted">in {run.shell}</span>
    <span class="flex-1"></span>
    <span class={["shrink-0 text-small", failed ? "text-error" : "text-muted"]}>{code}</span>
    <button type="button" class="ctx-chip-x" aria-label="Close the preview" title="Close" onclick={() => onclose("pick")}>
      <svg class="size-2.5" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
      </svg>
    </button>
  </div>
  <pre
    class="m-0 max-h-60 overflow-auto rounded-md bg-fg/5 px-2.5 py-2 font-mono text-[11.5px] leading-snug whitespace-pre text-fg">{run.output ||
      "(no output)"}</pre>
  <span class="text-[11px] leading-snug text-muted">
    Hermes gets this text with the command and its exit code. Colors are removed.{#if run.cut > 0}
      The first {run.cut} lines are left out: Hermes gets the last 200.{:else}
      A long output keeps its last 200 lines.{/if}
  </span>
</div>
