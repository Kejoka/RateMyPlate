<script lang="ts">
  import { Maximize2, Minimize2, Utensils } from 'lucide-svelte';
  import { loadAppwriteImagePreview } from '$lib/appwrite';

  let {
    src = '',
    alt = '',
    eager = false,
    expandLabels,
    class: className = ''
  }: {
    src?: string;
    alt?: string;
    eager?: boolean;
    expandLabels?: { expand: string; collapse: string };
    class?: string;
  } = $props();

  let failed = $state(false);
  let previousSrc = '';
  let displaySrc = $state('');
  let objectUrl = '';
  let expanded = $state(false);

  $effect(() => {
    const source = src;
    if (source === previousSrc) return;
    previousSrc = source;
    failed = false;
    expanded = false;
    // Private production images are loaded through the authenticated Worker;
    // never hand the internal marker to the browser as an <img> URL.
    displaySrc = source.startsWith('private-appwrite-file:') ? '' : source;
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = '';
    }

    let cancelled = false;
    let loadedObjectUrl = '';
    void loadAppwriteImagePreview(source).then((loadedSrc) => {
      if (cancelled) {
        if (loadedSrc) URL.revokeObjectURL(loadedSrc);
        return;
      }
      if (loadedSrc) {
        loadedObjectUrl = loadedSrc;
        objectUrl = loadedObjectUrl;
        displaySrc = loadedSrc;
      }
    });

    return () => {
      cancelled = true;
      if (loadedObjectUrl) {
        URL.revokeObjectURL(loadedObjectUrl);
        if (objectUrl === loadedObjectUrl) objectUrl = '';
      }
    };
  });
</script>

<div class={`meal-image ${className}`} class:expanded class:failed>
  {#if displaySrc && !failed}
    <img
      src={displaySrc}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onerror={() => {
        failed = true;
        expanded = false;
      }}
    />
    {#if expandLabels}
      <button
        class="toggle-photo"
        type="button"
        aria-label={expanded ? expandLabels.collapse : expandLabels.expand}
        aria-expanded={expanded}
        onclick={() => (expanded = !expanded)}
      >
        <span aria-hidden="true">
          {#if expanded}<Minimize2 size={16} />{:else}<Maximize2 size={16} />{/if}
        </span>
      </button>
    {/if}
  {:else}
    <div class="meal-image-fallback" role="img" aria-label={alt}>
      <Utensils size={18} strokeWidth={1.8} />
    </div>
  {/if}
</div>

<style>
  .meal-image {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border-radius: inherit;
    background: linear-gradient(135deg, #dbe8dc, #a4bfa8);
  }

  .meal-image img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center;
  }

  .meal-image-fallback {
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
    color: #52705d;
    background: linear-gradient(135deg, #dbe8dc, #b4cbb7);
  }

  .meal-image.expanded {
    position: relative;
    padding: 48px 14px;
    background: #1d3128;
  }

  .meal-image.expanded img {
    width: auto;
    height: auto;
    max-width: 100%;
    max-height: min(60vh, 32rem);
    max-height: min(60dvh, 32rem);
    margin-inline: auto;
    object-fit: contain;
  }

  .toggle-photo {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: end center;
    padding: 0 0 10px;
    border: 0;
    background: transparent;
    cursor: zoom-in;
  }

  .expanded .toggle-photo {
    cursor: zoom-out;
  }

  .toggle-photo:focus-visible {
    outline: 2px solid #fff;
    outline-offset: -4px;
  }

  .toggle-photo span {
    display: grid;
    width: 32px;
    height: 32px;
    place-items: center;
    border: 1px solid rgba(255, 255, 255, .24);
    border-radius: 10px;
    color: #f0f7f1;
    background: rgba(29, 49, 40, .78);
  }

  .expanded .toggle-photo span,
  .toggle-photo:hover span {
    background: #375747;
  }
</style>
