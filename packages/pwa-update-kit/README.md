# PWA update kit

Shared update infrastructure for FitProf, FitBuddy, and Khord. The package owns:

- the bounded client update state machine and diagnostic event log;
- server `version.json` metadata and build identifiers;
- cache-control headers for Vite development and preview;
- the production `dev-sw.js` worker that retires stale Vite development workers.

Product-specific UI text and rules that delay activation during an active class
or workout remain in each application.

Consumers install the versioned local tarball. After changing `src`, increment
the package version, create a new tarball from the FitProf root, update the three
application dependencies, and run each application's tests and production build.

```powershell
npm --cache .npm-cache pack --pack-destination packages\pwa-update-kit packages\pwa-update-kit
```
