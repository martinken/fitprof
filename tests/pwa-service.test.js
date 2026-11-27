import test from 'node:test';
import assert from 'node:assert/strict';
import { get } from 'svelte/store';
import { createPwaService, installPlatform, isStandaloneApp } from '../src/services/pwa-service.js';

test('standalone detection supports display mode and legacy iOS navigator state', () => {
  assert.equal(isStandaloneApp({ matchMedia: () => ({ matches: true }) }, {}), true);
  assert.equal(isStandaloneApp({ matchMedia: () => ({ matches: false }) }, { standalone: true }), true);
  assert.equal(isStandaloneApp({ matchMedia: () => ({ matches: false }) }, {}), false);
});

test('install instructions recognize iPhone, iPad, and touch-capable iPad desktop mode', () => {
  assert.equal(installPlatform({ userAgent: 'Mozilla/5.0 (iPhone)', platform: 'iPhone' }), 'apple-mobile');
  assert.equal(installPlatform({ userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 5 }), 'apple-mobile');
  assert.equal(installPlatform({ userAgent: 'Mozilla/5.0 (Windows NT 10.0)', platform: 'Win32' }), 'other');
});

test('manual update checks use the service-worker registration and surface a waiting update', async () => {
  let registrationOptions;
  let updateCalls = 0;
  const registration = {
    installing: null,
    active: { scriptURL: 'https://example.test/sw.js' },
    waiting: null,
    async update() { updateCalls += 1; }
  };
  const eventTarget = { addEventListener() {}, removeEventListener() {} };
  const service = createPwaService({
    registerSW(options) { registrationOptions = options; return async () => {}; },
    appVersion: '1.6.0',
    appBuildId: 'test-build',
    windowTarget: { ...eventTarget, matchMedia: () => ({ matches: false }), location: { href: 'https://example.test/routines/demo', origin: 'https://example.test' } },
    documentTarget: { ...eventTarget, visibilityState: 'visible' },
    navigatorTarget: { onLine: true },
    fetcher: async () => ({
      ok: true,
      status: 200,
      headers: { get: (name) => name === 'content-type' ? 'application/json' : null },
      async json() { return { schemaVersion: 1, version: '1.6.0', buildId: 'test-build' }; }
    }),
    consoleTarget: null,
    now: (() => { let value = 1000; return () => ++value; })()
  });

  service.start();
  registrationOptions.onRegisteredSW('./sw.js', registration);
  assert.equal(await service.checkForUpdate({ force: true }), 'current');
  assert.equal(updateCalls, 1);

  registration.waiting = {};
  registrationOptions.onNeedRefresh();
  assert.equal(get(service).updateAvailable, true);
  assert.equal(get(service).updateStatus, 'ready');
  service.stop();
});

test('a manual check joining a hung background check becomes visible and times out', async () => {
  let registrationOptions;
  const never = new Promise(() => {});
  const registration = {
    installing: null,
    active: { scriptURL: 'https://example.test/sw.js' },
    waiting: null,
    update() { return never; }
  };
  const eventTarget = { addEventListener() {}, removeEventListener() {} };
  const service = createPwaService({
    registerSW(options) { registrationOptions = options; return async () => {}; },
    appVersion: '1.5.3',
    windowTarget: { ...eventTarget, matchMedia: () => ({ matches: false }), location: { href: 'https://example.test/', origin: 'https://example.test' } },
    documentTarget: { ...eventTarget, visibilityState: 'visible' },
    navigatorTarget: { onLine: true },
    fetcher: async () => ({
      ok: true,
      status: 200,
      headers: { get: (name) => name === 'content-type' ? 'application/json' : null },
      async json() { return { schemaVersion: 1, version: '1.6.0', buildId: 'new-build' }; }
    }),
    consoleTarget: null,
    checkTimeoutMs: 10
  });

  service.start();
  registrationOptions.onRegisteredSW('/sw.js', registration);
  const resultPromise = service.checkForUpdate({ force: true });
  assert.equal(get(service).updateStatus, 'checking');
  assert.equal(await resultPromise, 'error');
  assert.equal(get(service).updateStatus, 'error');
  assert.equal(get(service).error.code, 'worker-update-timeout');
  assert.equal(get(service).serverVersion, '1.6.0');
  service.stop();
});

test('server build metadata detects a same-version rebuild independently of browser caches', async () => {
  let registrationOptions;
  const registration = {
    installing: null,
    active: { scriptURL: 'https://example.test/sw.js' },
    waiting: null,
    async update() {
      this.waiting = { scriptURL: 'https://example.test/sw.js', postMessage() {} };
    }
  };
  const eventTarget = { addEventListener() {}, removeEventListener() {} };
  const service = createPwaService({
    registerSW(options) { registrationOptions = options; return async () => {}; },
    appVersion: '1.6.0',
    appBuildId: 'old-build',
    windowTarget: { ...eventTarget, matchMedia: () => ({ matches: false }), location: { href: 'https://example.test/', origin: 'https://example.test' } },
    documentTarget: { ...eventTarget, visibilityState: 'visible' },
    navigatorTarget: { onLine: true },
    fetcher: async (url, options) => {
      assert.match(url, /version\.json\?check=/);
      assert.equal(options.cache, 'no-store');
      return {
        ok: true,
        status: 200,
        headers: { get: (name) => name === 'content-type' ? 'application/json' : null },
        async json() { return { schemaVersion: 1, version: '1.6.0', buildId: 'new-build' }; }
      };
    },
    consoleTarget: null
  });

  service.start();
  registrationOptions.onRegisteredSW('/sw.js', registration);
  assert.equal(await service.checkForUpdate({ force: true }), 'ready');
  assert.equal(get(service).serverUpdateAvailable, true);
  assert.equal(get(service).serverVersion, '1.6.0');
  assert.equal(get(service).serverBuildId, 'new-build');
  assert.equal(get(service).updateAvailable, true);
  service.stop();
});

test('server routing mistakes are retained as diagnostics when the worker check succeeds', async () => {
  let registrationOptions;
  const registration = {
    installing: null,
    active: { scriptURL: 'https://example.test/sw.js' },
    waiting: null,
    async update() {}
  };
  const eventTarget = { addEventListener() {}, removeEventListener() {} };
  const service = createPwaService({
    registerSW(options) { registrationOptions = options; return async () => {}; },
    appVersion: '1.6.0',
    appBuildId: 'build',
    windowTarget: { ...eventTarget, matchMedia: () => ({ matches: false }), location: { href: 'https://example.test/', origin: 'https://example.test' } },
    documentTarget: { ...eventTarget, visibilityState: 'visible' },
    navigatorTarget: { onLine: true },
    fetcher: async () => ({
      ok: true,
      status: 200,
      headers: { get: (name) => name === 'content-type' ? 'text/html' : null },
      async json() { throw new Error('should not parse HTML'); }
    }),
    consoleTarget: null
  });

  service.start();
  registrationOptions.onRegisteredSW('/sw.js', registration);
  assert.equal(await service.checkForUpdate({ force: true }), 'current');
  assert.equal(get(service).warning.code, 'version-wrong-content-type');
  assert.equal(get(service).diagnostics.some((entry) => entry.event === 'version-check-failed'), true);
  service.stop();
});

test('manual checks recover when the registration callback never arrives', async () => {
  let registeredUrl;
  let registeredOptions;
  let updateCalls = 0;
  const registration = {
    scope: 'https://example.test/',
    installing: null,
    active: { scriptURL: 'https://example.test/sw.js' },
    waiting: null,
    async update() { updateCalls += 1; }
  };
  const serviceWorkers = {
    controller: null,
    addEventListener() {},
    removeEventListener() {},
    async getRegistration() { return undefined; },
    async register(url, options) {
      registeredUrl = url;
      registeredOptions = options;
      return registration;
    }
  };
  const eventTarget = { addEventListener() {}, removeEventListener() {} };
  const service = createPwaService({
    registerSW() { return async () => {}; },
    appVersion: '1.6.0',
    windowTarget: { ...eventTarget, matchMedia: () => ({ matches: false }), location: { href: 'https://example.test/routines/example', origin: 'https://example.test' } },
    documentTarget: { ...eventTarget, visibilityState: 'visible' },
    navigatorTarget: { onLine: true, serviceWorker: serviceWorkers },
    fetcher: async () => ({
      ok: true,
      status: 200,
      headers: { get: (name) => name === 'content-type' ? 'application/json' : null },
      async json() { return { schemaVersion: 1, version: '1.6.0', buildId: 'build' }; }
    }),
    consoleTarget: null
  });

  service.start();
  assert.equal(await service.checkForUpdate({ force: true }), 'current');
  assert.equal(registeredUrl, 'https://example.test/sw.js');
  assert.deepEqual(registeredOptions, { scope: '/', updateViaCache: 'none' });
  assert.equal(updateCalls, 1);
  assert.equal(get(service).serviceWorkerRegistered, true);
  service.stop();
});

test('applying a waiting update requests activation and reloads on controller change', async () => {
  let registrationOptions;
  let controllerChange;
  let postedMessage;
  let reloadCalls = 0;
  const waiting = {
    scriptURL: 'https://example.test/sw.js',
    postMessage(message) { postedMessage = message; }
  };
  const registration = {
    scope: 'https://example.test/',
    installing: null,
    active: { scriptURL: 'https://example.test/sw.js' },
    waiting,
    async update() {}
  };
  const serviceWorkers = {
    controller: { scriptURL: 'https://example.test/sw.js' },
    addEventListener(type, listener) {
      if (type === 'controllerchange') controllerChange = listener;
    },
    removeEventListener() {}
  };
  const eventTarget = { addEventListener() {}, removeEventListener() {} };
  const service = createPwaService({
    registerSW(options) { registrationOptions = options; return async () => {}; },
    appVersion: '1.5.3',
    windowTarget: {
      ...eventTarget,
      matchMedia: () => ({ matches: true }),
      location: { href: 'https://example.test/', origin: 'https://example.test', reload() { reloadCalls += 1; } }
    },
    documentTarget: { ...eventTarget, visibilityState: 'visible' },
    navigatorTarget: { onLine: true, serviceWorker: serviceWorkers },
    consoleTarget: null
  });

  service.start();
  registrationOptions.onRegisteredSW('/sw.js', registration);
  assert.equal(await service.applyUpdate(), true);
  assert.deepEqual(postedMessage, { type: 'SKIP_WAITING' });
  controllerChange();
  assert.equal(reloadCalls, 1);
  service.stop();
});
