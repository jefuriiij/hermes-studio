<script lang="ts">
  // A line across the chat where Hermes was stopped or started again (issue
  // #4, mock board 32B): the process, not the conversation, so it is quiet.
  import { clock } from "$lib/format";

  let { event, at }: { event: "stopped" | "started"; at: number } = $props();
</script>

<div class="flex items-center gap-2.5 py-0.5 text-small text-muted">
  <span class="flex-1 border-t border-border" aria-hidden="true"></span>
  <span class="flex items-center gap-1.5 whitespace-nowrap">
    <span
      class={["size-1.5 shrink-0 rounded-full", event === "stopped" ? "border border-muted" : "bg-success"]}
      aria-hidden="true"
    ></span>
    {event === "stopped" ? `Stopped at ${clock(at)}` : `Started again at ${clock(at)}`}
  </span>
  <span class="flex-1 border-t border-border" aria-hidden="true"></span>
</div>
