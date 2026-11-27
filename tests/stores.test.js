import test from 'node:test';
import assert from 'node:assert/strict';
import { get } from 'svelte/store';
import { createAppStores } from '../src/app/stores.js';

function repositoriesStub() {
  return {
    settings: { get: async () => ({}), save: async (value) => value },
    sessions: { get: async () => null, save: async () => {}, clear: async () => {} },
    schedule: { recordCompletion: async (value) => ({ session: value }) }
  };
}

test('routine type filter remains in app state while views change', () => {
  const stores = createAppStores(repositoriesStub());

  assert.equal(get(stores.routineTypeFilter), 'all');
  stores.routineTypeFilter.set('pilates');
  assert.equal(get(stores.routineTypeFilter), 'pilates');
});
