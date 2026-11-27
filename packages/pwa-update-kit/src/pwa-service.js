import { writable } from 'svelte/store';

const HOUR = 60 * 60 * 1000;
const MINUTE = 60 * 1000;
const CHECK_TIMEOUT = 12 * 1000;
const INSTALL_TIMEOUT = 8 * 1000;
const MAX_DIAGNOSTICS = 20;

class UpdateCheckError extends Error {
  constructor(code, message, cause) {
    super(message, cause ? { cause } : undefined);
    this.name = 'UpdateCheckError';
    this.code = code;
  }
}

function errorDetails(error, fallbackCode = 'unknown') {
  return {
    code: error?.code ?? fallbackCode,
    name: error?.name ?? 'Error',
    message: error?.message ?? String(error ?? 'Unknown update error')
  };
}

function absoluteUrl(value, windowTarget) {
  try {
    return new URL(value, windowTarget?.location?.origin ?? windowTarget?.location?.href).href;
  } catch {
    return value;
  }
}

export function isStandaloneApp(windowTarget = globalThis.window, navigatorTarget = globalThis.navigator) {
  return Boolean(
    windowTarget?.matchMedia?.('(display-mode: standalone)').matches
    || navigatorTarget?.standalone
  );
}

export function installPlatform(navigatorTarget = globalThis.navigator) {
  const userAgent = navigatorTarget?.userAgent ?? '';
  const platform = navigatorTarget?.platform ?? '';
  const appleMobile = /iPad|iPhone|iPod/i.test(userAgent)
    || (platform === 'MacIntel' && Number(navigatorTarget?.maxTouchPoints) > 1);
  return appleMobile ? 'apple-mobile' : 'other';
}

export function createPwaService({
  registerSW,
  appName = 'App',
  appVersion = 'unknown',
  appBuildId = 'unknown',
  serviceWorkerPath = '/sw.js',
  serviceWorkerScope = '/',
  versionPath = '/version.json',
  windowTarget = globalThis.window,
  documentTarget = globalThis.document,
  navigatorTarget = globalThis.navigator,
  fetcher = globalThis.fetch,
  consoleTarget = globalThis.console,
  now = () => Date.now(),
  checkIntervalMs = HOUR,
  minimumCheckGapMs = MINUTE,
  checkTimeoutMs = CHECK_TIMEOUT,
  installTimeoutMs = INSTALL_TIMEOUT
} = {}) {
  const serviceWorkers = navigatorTarget?.serviceWorker;
  const defaultServiceWorkerUrl = absoluteUrl(serviceWorkerPath, windowTarget);
  const versionUrl = absoluteUrl(versionPath, windowTarget);
  const scopeUrl = absoluteUrl(serviceWorkerScope, windowTarget);
  const initialState = {
    installed: isStandaloneApp(windowTarget, navigatorTarget),
    installAvailable: false,
    updateAvailable: false,
    serverUpdateAvailable: false,
    updateStatus: 'idle',
    checkStage: 'idle',
    lastCheckedAt: null,
    lastCheckStartedAt: null,
    lastCheckDurationMs: null,
    lastCheckResult: null,
    appVersion,
    appBuildId,
    serverVersion: null,
    serverBuildId: null,
    serviceWorkerSupported: Boolean(serviceWorkers),
    serviceWorkerRegistered: false,
    serviceWorkerUrl: null,
    serviceWorkerScope: null,
    controllerUrl: serviceWorkers?.controller?.scriptURL ?? null,
    error: null,
    warning: null,
    diagnostics: []
  };
  const state = writable(initialState);
  let currentState = initialState;
  let registration;
  let serviceWorkerUrl = defaultServiceWorkerUrl;
  let applyServiceWorkerUpdate;
  let deferredInstallPrompt;
  let intervalId;
  let lastCheckStartedAt = 0;
  let checkingPromise;
  let started = false;
  let checkSequence = 0;
  let reloadForUpdate = false;

  const scheduleTimeout = windowTarget?.setTimeout?.bind(windowTarget) ?? globalThis.setTimeout;
  const cancelTimeout = windowTarget?.clearTimeout?.bind(windowTarget) ?? globalThis.clearTimeout;

  const setState = (patch) => state.update((value) => {
    currentState = { ...value, ...patch };
    return currentState;
  });

  function addDiagnostic(event, detail = {}, level = 'info') {
    const entry = { at: new Date(now()).toISOString(), event, ...detail };
    setState({ diagnostics: [...currentState.diagnostics, entry].slice(-MAX_DIAGNOSTICS) });
    const logger = level === 'error' ? consoleTarget?.error : level === 'warn' ? consoleTarget?.warn : consoleTarget?.info;
    logger?.call(consoleTarget, `[${appName} update] ${event}`, detail);
  }

  function setRegistration(nextRegistration, nextUrl = serviceWorkerUrl) {
    registration = nextRegistration;
    serviceWorkerUrl = absoluteUrl(nextUrl || defaultServiceWorkerUrl, windowTarget);
    setState({
      serviceWorkerRegistered: Boolean(registration),
      serviceWorkerUrl: registration?.active?.scriptURL
        ?? registration?.waiting?.scriptURL
        ?? registration?.installing?.scriptURL
        ?? serviceWorkerUrl,
      serviceWorkerScope: registration?.scope ?? null,
      controllerUrl: serviceWorkers?.controller?.scriptURL ?? currentState.controllerUrl
    });
  }

  function withTimeout(promise, timeoutMs, code, message) {
    if (!scheduleTimeout || timeoutMs <= 0) return Promise.resolve(promise);
    return new Promise((resolve, reject) => {
      const timeout = scheduleTimeout(() => reject(new UpdateCheckError(code, message)), timeoutMs);
      Promise.resolve(promise).then(
        (value) => {
          cancelTimeout?.(timeout);
          resolve(value);
        },
        (error) => {
          cancelTimeout?.(timeout);
          reject(error);
        }
      );
    });
  }

  function markInstalled() {
    deferredInstallPrompt = null;
    setState({ installed: true, installAvailable: false });
  }

  function captureInstallPrompt(event) {
    event.preventDefault();
    deferredInstallPrompt = event;
    setState({ installAvailable: true });
  }

  async function readServerVersion(checkId) {
    if (typeof fetcher !== 'function') {
      throw new UpdateCheckError('version-fetch-unavailable', 'This browser cannot request the server version.');
    }
    const requestUrl = new URL(versionUrl);
    requestUrl.searchParams.set('check', `${now()}-${checkId}`);
    addDiagnostic('version-request-started', { checkId, path: requestUrl.pathname });
    const response = await withTimeout(
      fetcher(requestUrl.href, {
        cache: 'no-store',
        headers: { Accept: 'application/json' }
      }),
      checkTimeoutMs,
      'version-timeout',
      `The server version request did not finish within ${Math.round(checkTimeoutMs / 1000)} seconds.`
    );
    const contentType = response?.headers?.get?.('content-type') ?? null;
    addDiagnostic('version-response-received', {
      checkId,
      status: response?.status ?? null,
      contentType,
      cacheControl: response?.headers?.get?.('cache-control') ?? null,
      etag: response?.headers?.get?.('etag') ?? null
    });
    if (!response?.ok) {
      throw new UpdateCheckError('version-http-error', `The server returned HTTP ${response?.status ?? 'unknown'} for version.json.`);
    }
    if (contentType && !/json/i.test(contentType)) {
      throw new UpdateCheckError('version-wrong-content-type', `The server returned ${contentType} instead of JSON for version.json.`);
    }
    let metadata;
    try {
      metadata = await withTimeout(
        response.json(),
        checkTimeoutMs,
        'version-body-timeout',
        'The server version response could not be read.'
      );
    } catch (error) {
      if (error instanceof UpdateCheckError) throw error;
      throw new UpdateCheckError('version-invalid-json', 'The server returned invalid version information.', error);
    }
    if (metadata?.schemaVersion !== 1 || typeof metadata.version !== 'string' || !metadata.version.trim()) {
      throw new UpdateCheckError('version-invalid-data', 'The server version information is incomplete or unsupported.');
    }
    setState({ serverVersion: metadata.version, serverBuildId: metadata.buildId ?? null });
    return metadata;
  }

  async function ensureRegistration(checkId) {
    if (registration) return registration;
    if (!serviceWorkers) {
      throw new UpdateCheckError('service-worker-unsupported', 'Service workers are not available in this browser context.');
    }
    setState({ checkStage: 'finding-worker' });
    addDiagnostic('worker-registration-search-started', { checkId, scope: scopeUrl });
    let found = await withTimeout(
      serviceWorkers.getRegistration?.(scopeUrl),
      checkTimeoutMs,
      'registration-search-timeout',
      'iOS did not finish looking up the service worker registration.'
    );
    if (!found && typeof serviceWorkers.register === 'function') {
      addDiagnostic('worker-registration-fallback-started', { checkId, scriptUrl: serviceWorkerUrl });
      found = await withTimeout(
        serviceWorkers.register(serviceWorkerUrl, { scope: serviceWorkerScope, updateViaCache: 'none' }),
        checkTimeoutMs,
        'registration-timeout',
        'iOS did not finish registering the update worker.'
      );
    }
    if (!found) {
      throw new UpdateCheckError('registration-unavailable', `No service worker registration is available for ${appName}.`);
    }
    setRegistration(found);
    addDiagnostic('worker-registration-found', {
      checkId,
      scope: found.scope ?? null,
      scriptUrl: currentState.serviceWorkerUrl
    });
    return found;
  }

  async function waitForInstallation(worker, checkId) {
    if (!worker) return;
    if (worker.state === 'redundant') {
      throw new UpdateCheckError('worker-redundant', 'The downloaded service worker was rejected by iOS.');
    }
    if (worker.state === 'installed' || worker.state === 'activated') return;
    setState({ checkStage: 'installing-worker' });
    addDiagnostic('worker-installation-started', { checkId, scriptUrl: worker.scriptURL ?? null });
    await withTimeout(new Promise((resolve, reject) => {
      const handleStateChange = () => {
        if (worker.state === 'redundant') {
          worker.removeEventListener('statechange', handleStateChange);
          reject(new UpdateCheckError('worker-redundant', 'The downloaded service worker was rejected by iOS.'));
        } else if (worker.state === 'installed' || worker.state === 'activated') {
          worker.removeEventListener('statechange', handleStateChange);
          resolve();
        }
      };
      worker.addEventListener('statechange', handleStateChange);
    }), installTimeoutMs, 'worker-install-timeout', `iOS did not finish preparing the update within ${Math.round(installTimeoutMs / 1000)} seconds.`);
  }

  function finishCheck(result, startedAt, patch = {}) {
    const finishedAt = now();
    setState({
      checkStage: 'complete',
      lastCheckedAt: finishedAt,
      lastCheckDurationMs: Math.max(0, finishedAt - startedAt),
      lastCheckResult: result,
      ...patch
    });
    addDiagnostic('check-finished', { result, durationMs: Math.max(0, finishedAt - startedAt) }, result === 'error' ? 'error' : 'info');
    return result;
  }

  async function performUpdateCheck({ force = false } = {}) {
    const checkId = ++checkSequence;
    const startedAt = now();
    if (!force && startedAt - lastCheckStartedAt < minimumCheckGapMs) return 'skipped';
    lastCheckStartedAt = startedAt;
    setState({
      updateStatus: 'checking',
      checkStage: 'starting',
      lastCheckStartedAt: startedAt,
      lastCheckResult: null,
      error: null,
      warning: null
    });
    addDiagnostic('check-started', { checkId, force, appVersion, appBuildId });

    if (navigatorTarget?.onLine === false) {
      return finishCheck('offline', startedAt, {
        updateStatus: 'offline',
        error: { code: 'offline', name: 'UpdateCheckError', message: 'The device reports that it is offline.' }
      });
    }

    let metadata;
    let versionError;
    setState({ checkStage: 'checking-server' });
    try {
      metadata = await readServerVersion(checkId);
    } catch (error) {
      versionError = errorDetails(error, 'version-check-failed');
      addDiagnostic('version-check-failed', { checkId, ...versionError }, 'warn');
    }

    const serverUpdateAvailable = Boolean(metadata && (
      metadata.version !== appVersion
      || (metadata.buildId && appBuildId !== 'unknown' && metadata.buildId !== appBuildId)
    ));
    setState({ serverUpdateAvailable });

    let workerError;
    try {
      const workerRegistration = await ensureRegistration(checkId);
      if (!workerRegistration.waiting && !currentState.updateAvailable) {
        setState({ checkStage: 'checking-worker' });
        addDiagnostic('worker-update-started', { checkId, scriptUrl: currentState.serviceWorkerUrl });
        await withTimeout(
          workerRegistration.update(),
          checkTimeoutMs,
          'worker-update-timeout',
          `iOS did not finish checking the service worker within ${Math.round(checkTimeoutMs / 1000)} seconds.`
        );
        await waitForInstallation(workerRegistration.installing, checkId);
      }
      setRegistration(workerRegistration);
    } catch (error) {
      workerError = errorDetails(error, 'worker-check-failed');
      addDiagnostic('worker-check-failed', { checkId, ...workerError }, 'warn');
    }

    const workerReady = Boolean(registration?.waiting || currentState.updateAvailable);
    if (workerReady) {
      return finishCheck('ready', startedAt, {
        updateAvailable: true,
        updateStatus: 'ready',
        error: null,
        warning: versionError
      });
    }
    if (serverUpdateAvailable) {
      const error = workerError ?? {
        code: 'worker-not-ready',
        name: 'UpdateCheckError',
        message: `Version ${metadata.version} is on the server, but iOS has not made its service worker ready.`
      };
      return finishCheck('error', startedAt, {
        updateAvailable: false,
        updateStatus: 'error',
        error,
        warning: versionError
      });
    }
    if (metadata) {
      return finishCheck('current', startedAt, {
        updateAvailable: false,
        updateStatus: 'current',
        error: null,
        warning: workerError
      });
    }
    if (workerError) {
      return finishCheck('error', startedAt, {
        updateAvailable: false,
        updateStatus: workerError.code === 'service-worker-unsupported' ? 'unavailable' : 'error',
        error: workerError,
        warning: versionError
      });
    }
    return finishCheck('current', startedAt, {
      updateAvailable: false,
      updateStatus: 'current',
      error: null,
      warning: versionError
    });
  }

  function checkForUpdate(options = {}) {
    if (checkingPromise) {
      if (!options.silent) {
        setState({ updateStatus: 'checking', checkStage: currentState.checkStage || 'starting', error: null });
        addDiagnostic('manual-check-joined-running-check');
      }
      return checkingPromise;
    }
    checkingPromise = performUpdateCheck(options).finally(() => (checkingPromise = null));
    return checkingPromise;
  }

  function checkWhenActive() {
    if (!documentTarget || documentTarget.visibilityState === 'visible') {
      checkForUpdate({ silent: true }).catch((error) => {
        const details = errorDetails(error, 'background-check-failed');
        setState({ updateStatus: 'error', error: details });
        addDiagnostic('background-check-failed', details, 'error');
      });
    }
  }

  function handleControllerChange() {
    setState({ controllerUrl: serviceWorkers?.controller?.scriptURL ?? null });
    addDiagnostic('worker-controller-changed', { scriptUrl: serviceWorkers?.controller?.scriptURL ?? null });
    if (reloadForUpdate) {
      reloadForUpdate = false;
      windowTarget?.location?.reload?.();
    }
  }

  function start({ onOfflineReady = () => {}, onUpdateReady = () => {}, onRegisterError = () => {} } = {}) {
    if (started || typeof registerSW !== 'function') return;
    started = true;
    windowTarget?.addEventListener?.('beforeinstallprompt', captureInstallPrompt);
    windowTarget?.addEventListener?.('appinstalled', markInstalled);
    windowTarget?.addEventListener?.('online', checkWhenActive);
    windowTarget?.addEventListener?.('pageshow', checkWhenActive);
    documentTarget?.addEventListener?.('visibilitychange', checkWhenActive);
    serviceWorkers?.addEventListener?.('controllerchange', handleControllerChange);

    try {
      applyServiceWorkerUpdate = registerSW({
        immediate: true,
        onNeedRefresh() {
          setState({ updateAvailable: true, updateStatus: 'ready', error: null });
          addDiagnostic('worker-update-ready');
          onUpdateReady();
        },
        onOfflineReady() {
          addDiagnostic('offline-cache-ready');
          onOfflineReady();
        },
        onRegisteredSW(swUrl, swRegistration) {
          setRegistration(swRegistration, swUrl);
          addDiagnostic('worker-registered', {
            scope: swRegistration?.scope ?? null,
            scriptUrl: currentState.serviceWorkerUrl
          });
          if (registration?.waiting) {
            setState({ updateAvailable: true, updateStatus: 'ready', error: null });
            onUpdateReady();
          } else {
            checkForUpdate({ force: true, silent: true });
          }
          if (!intervalId && windowTarget?.setInterval) {
            intervalId = windowTarget.setInterval(checkWhenActive, checkIntervalMs);
          }
        },
        onRegisterError(error) {
          const details = errorDetails(error, 'registration-failed');
          setState({ updateStatus: 'error', error: details });
          addDiagnostic('worker-registration-failed', details, 'error');
          onRegisterError(error);
        }
      });
    } catch (error) {
      const details = errorDetails(error, 'registration-start-failed');
      setState({ updateStatus: 'error', error: details });
      addDiagnostic('worker-registration-start-failed', details, 'error');
      onRegisterError(error);
    }
  }

  async function install() {
    if (currentState.installed) return { status: 'installed' };
    if (!deferredInstallPrompt) return { status: 'instructions', platform: installPlatform(navigatorTarget) };
    await deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    setState({ installAvailable: false });
    if (choice?.outcome === 'accepted') markInstalled();
    return { status: choice?.outcome === 'accepted' ? 'installed' : 'dismissed' };
  }

  async function applyUpdate() {
    try {
      if (registration?.waiting) {
        addDiagnostic('worker-activation-requested', { scriptUrl: registration.waiting.scriptURL ?? null });
        reloadForUpdate = true;
        registration.waiting.postMessage({ type: 'SKIP_WAITING' });
        return true;
      }
      if (typeof applyServiceWorkerUpdate === 'function') {
        await withTimeout(
          applyServiceWorkerUpdate(true),
          checkTimeoutMs,
          'worker-activation-timeout',
          'iOS did not finish activating the update.'
        );
        return true;
      }
      throw new UpdateCheckError('worker-activation-unavailable', 'No prepared update worker is available.');
    } catch (error) {
      const details = errorDetails(error, 'worker-activation-failed');
      setState({ updateStatus: 'error', error: details });
      addDiagnostic('worker-activation-failed', details, 'error');
      return false;
    }
  }

  function stop() {
    if (intervalId) windowTarget?.clearInterval?.(intervalId);
    windowTarget?.removeEventListener?.('beforeinstallprompt', captureInstallPrompt);
    windowTarget?.removeEventListener?.('appinstalled', markInstalled);
    windowTarget?.removeEventListener?.('online', checkWhenActive);
    windowTarget?.removeEventListener?.('pageshow', checkWhenActive);
    documentTarget?.removeEventListener?.('visibilitychange', checkWhenActive);
    serviceWorkers?.removeEventListener?.('controllerchange', handleControllerChange);
    started = false;
  }

  return { subscribe: state.subscribe, start, stop, install, checkForUpdate, applyUpdate };
}
