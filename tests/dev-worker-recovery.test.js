import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { recoveryWorkerSource } from 'pwa-update-kit/recovery-worker';

test('legacy development worker yields controlled windows back to the production app', async () => {
  const listeners = {};
  const navigated = [];
  let unregistered = false;
  let skippedWaiting = false;
  const client = {
    url: 'https://example.test/routines',
    async navigate(url) { navigated.push(url); }
  };
  const self = {
    addEventListener(type, listener) { listeners[type] = listener; },
    async skipWaiting() { skippedWaiting = true; },
    registration: {
      async unregister() { unregistered = true; }
    },
    clients: {
      async matchAll(options) {
        assert.equal(options.type, 'window');
        return [client];
      }
    }
  };

  runInNewContext(recoveryWorkerSource, { self });
  listeners.install();
  assert.equal(skippedWaiting, true);

  let activation;
  listeners.activate({ waitUntil(promise) { activation = promise; } });
  await activation;

  assert.equal(unregistered, true);
  assert.deepEqual(navigated, [client.url]);
});
