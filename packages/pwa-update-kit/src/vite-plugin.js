import { recoveryWorkerSource } from './recovery-worker.js';

const diagnosticHeaders = {
  'Cache-Control': 'no-store, max-age=0',
  Pragma: 'no-cache'
};

export function pwaUpdateBuild({ appName, version, now = () => Date.now() }) {
  if (!appName || !version) throw new Error('pwaUpdateBuild requires appName and version.');

  const builtAt = new Date(now()).toISOString();
  const buildId = `${version}-${now().toString(36)}`;
  const metadataSource = `${JSON.stringify({ schemaVersion: 1, version, buildId, builtAt }, null, 2)}\n`;
  const logPrefix = `[${appName} update server]`;

  function metadataRequest(request) {
    const requestUrl = new URL(request.url, 'https://pwa.local');
    return requestUrl.pathname === '/version.json' ? requestUrl : null;
  }

  function setDiagnosticHeaders(response) {
    Object.entries(diagnosticHeaders).forEach(([name, value]) => response.setHeader(name, value));
  }

  const plugin = {
    name: `${appName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-pwa-update-build`,
    config() {
      return {
        define: {
          'import.meta.env.APP_VERSION': JSON.stringify(version),
          'import.meta.env.APP_BUILD_ID': JSON.stringify(buildId)
        },
        server: { headers: diagnosticHeaders },
        preview: { headers: diagnosticHeaders }
      };
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const requestUrl = metadataRequest(request);
        if (!requestUrl) return next();
        console.info(`${logPrefix} ${request.method} ${requestUrl.pathname}${requestUrl.search}`);
        response.statusCode = 200;
        response.setHeader('Content-Type', 'application/json; charset=utf-8');
        setDiagnosticHeaders(response);
        response.end(metadataSource);
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((request, response, next) => {
        const requestUrl = metadataRequest(request);
        if (!requestUrl) return next();
        console.info(`${logPrefix} ${request.method} ${requestUrl.pathname}${requestUrl.search}`);
        setDiagnosticHeaders(response);
        next();
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: metadataSource });
      this.emitFile({ type: 'asset', fileName: 'dev-sw.js', source: recoveryWorkerSource });
    }
  };

  return { plugin, buildId, diagnosticHeaders };
}
