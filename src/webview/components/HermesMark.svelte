<script lang="ts">
  /** Box size in px; the logo scales with it. */
  let { size = 18 }: { size?: number } = $props();
</script>

<!-- The Hermes Studio logo (resources/brand/icon.svg without its ASCII
     shading), the same blue tile as the toolbar button. Decorative: the
     "Hermes" text beside it (or the heading) names it. -->
<svg class="hermes-mark" width={size} height={size} viewBox="0 0 256 256" aria-hidden="true">
  <rect width="256" height="256" rx="56" fill="#0000F2" />
  <path fill="#FFFFFF" d="M76 68h30v45h44V68h30v120h-30V139h-44v49h-30z" />
  <path
    fill="#FFFFFF"
    d="M174.6 68C189 53.6 208.8 41.9 232.2 39.2C222.3 47.3 215.1 55.4 208.8 62.6C215.1 59.9 221.4 58.1 228.6 57.2C220.5 65.3 213.3 71.6 206.1 76.1C211.5 75.2 216.9 74.8 222.3 75.2C211.5 85.1 196.2 92.3 180 95L174.6 95Z"
  />
</svg>
