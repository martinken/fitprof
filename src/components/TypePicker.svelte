<script>
  import { tick } from 'svelte';
  import { collectTypes, formatTypeLabel, normalizeType } from '../domain/types.js';

  export let value = '';
  export let options = [];
  export let label = 'Type';
  export let error = '';

  const CREATE_NEW = '__create_new_type__';
  let creating = false;
  let customInput;

  $: availableTypes = collectTypes(options);
  $: normalizedValue = normalizeType(value);
  $: valueIsKnown = availableTypes.includes(normalizedValue);
  $: if (creating && normalizedValue && valueIsKnown) creating = false;
  $: selectedValue = creating ? CREATE_NEW : (valueIsKnown ? normalizedValue : '');

  async function choose(event) {
    const next = event.currentTarget.value;
    if (next === CREATE_NEW) {
      creating = true;
      value = '';
      await tick();
      customInput?.focus();
      return;
    }
    creating = false;
    value = next;
  }
</script>

<div class="type-field">
  <label>{label}
    <select value={selectedValue} on:change={choose} aria-invalid={error ? 'true' : undefined}>
      <option value="" disabled>Choose a type…</option>
      {#each availableTypes as type}<option value={type}>{formatTypeLabel(type)}</option>{/each}
      <option value={CREATE_NEW}>+ Create new type…</option>
    </select>
  </label>
  {#if creating}
    <label>New type name
      <input bind:this={customInput} bind:value maxlength="100" placeholder="For example, balance" aria-invalid={error ? 'true' : undefined} />
    </label>
  {/if}
  {#if error}<span class="field-error">{error}</span>{/if}
</div>

<style>
  .type-field { display: grid; gap: .65rem; }
  .field-error { color: var(--danger); font-size: .82rem; font-weight: 700; }
</style>
