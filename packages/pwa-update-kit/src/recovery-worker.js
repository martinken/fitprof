export const recoveryWorkerSource = `// Recovery worker for origins that were previously controlled by Vite's
// development service worker. Keep this file available: old registrations
// update their original /dev-sw.js URL before the production app can register
// /sw.js.
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window' });
    await self.registration.unregister();
    await Promise.all(windows.map((client) => (
      typeof client.navigate === 'function'
        ? client.navigate(client.url).catch(() => undefined)
        : undefined
    )));
  })());
});
`;
