<script lang="ts">
  let { checked }: { checked: boolean } = $props();
</script>

<span class={['select-check', { checked }]}>
  {#if checked}
    <span class="material-icons-outlined" style="font-size: 18px;">check</span>
  {/if}
</span>

<style>
  .select-check {
    position: absolute;
    top: 8px;
    left: 8px;
    width: 22px;
    height: 22px;
    border-radius: 6px;
    border: 2px solid rgba(255, 255, 255, 0.6);
    background: rgba(0, 0, 0, 0.3);
    display: flex;
    align-items: center;
    justify-content: center;
    color: white;
  }

  .select-check.checked {
    background: var(--accent);
    border-color: var(--accent);
  }
</style>
