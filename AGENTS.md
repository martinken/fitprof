# FitProf agent guide

FitProf is an offline-first, single-user PWA for fitness instructors to build
routines and coach classes. It is designed primarily for touch use on an iPad
in landscape orientation, while remaining usable in portrait and current
Windows browsers.

The app has not been distributed to anyone so you can make changes without concern
for backwards compatibility right now.

## Sources of truth

1. `design.md` defines product behavior, validation, persistence, PWA, and
   accessibility requirements.
2. The canonical HTML files in `mockups/` define visual design and responsive
   layout.
3. `plan.md` documents architecture and the original implementation sequence.
4. `README.md` documents current setup and user-facing workflows.

When documentation and implemented, tested behavior differ, investigate before
changing either. Do not edit the design documents or mockups unless requested.

## Technical guardrails

- Use Svelte 4, Vite 5, plain JavaScript, vanilla CSS, Dexie/IndexedDB, and
  `vite-plugin-pwa`.
- Keep the app local-only: no backend, accounts, or synchronization.
- Keep business rules and persistence logic outside Svelte views.
- Preserve offline operation, touch-friendly controls, keyboard access, and
  responsive layouts.
- Exercise and block types are data-driven; users may select an existing type
  or create/import a new one. Routine type is independent.
- Avoid TypeScript, CSS frameworks, PostCSS, and unnecessary dependencies.
- Preserve existing user changes and do not create commits unless requested.

## Verification

Run `npm test` and `npm run build` after relevant changes. For browser checks,
run `npm run dev` and use the IndexedDB harness at
`https://localhost:5183/db-harness.html`. The preview server uses port `5184`.
Use the ignored mkcert files in `certs/` for trusted local HTTPS when available;
otherwise Vite falls back to basic SSL. Treat the three canonical mockups as
the visual references, especially at 1024x768 and in portrait.
