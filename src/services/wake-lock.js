export function createWakeLock() {
  let sentinel = null;

  async function acquire() {
    if (sentinel || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return false;
    try {
      sentinel = await navigator.wakeLock.request('screen');
      sentinel.addEventListener('release', () => { sentinel = null; }, { once: true });
      return true;
    } catch {
      sentinel = null;
      return false;
    }
  }

  async function release() {
    const current = sentinel;
    sentinel = null;
    await current?.release().catch(() => {});
  }

  return { acquire, release, get active() { return Boolean(sentinel); } };
}
