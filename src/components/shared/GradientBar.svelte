<script>
  let { segments = [], stops = [], barHeight = 46 } = $props();
</script>

<div class="gb-wrap">
  <div class="gb-bar" style="height:{barHeight}px">
    {#each segments as col}
      <div style="background:{col}"></div>
    {/each}
  </div>
  <div class="gb-stops">
    {#each stops as stop}
      <div class="gb-stop" style="left:{stop.pos * 100}%; --sc:{stop.hex}"></div>
    {/each}
  </div>
</div>

<style>
  .gb-wrap {
    position: relative;
    width: 100%;
  }
  .gb-bar {
    width: 100%;
    display: flex;
    border-radius: var(--radius-sm);
    overflow: hidden;
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08), var(--shadow-card);
  }
  .gb-bar > div { flex: 1; }
  .gb-stops {
    position: absolute;
    top: -5px;
    left: 0;
    right: 0;
    height: 10px;
    pointer-events: none;
  }
  .gb-stop {
    position: absolute;
    top: 0;
    width: 9px;
    height: 9px;
    border-radius: 2px;
    background: var(--sc);
    border: 1.5px solid rgba(255, 255, 255, 0.55);
    transform: translateX(-50%) rotate(45deg);
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.45);
  }
</style>
