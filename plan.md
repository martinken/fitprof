# FitProf implementation plan

## Purpose and handoff

This document is the implementation roadmap for FitProf. It is intended to be
followed by ChatGPT or another coding agent in a later session. Do not redesign
the product while implementing it. Work through the phases in order, keep each
phase runnable, and verify its exit criteria before moving to the next phase.

The source-of-truth order is:

1. `design.md` for product behavior, validation, persistence, offline, and
   accessibility requirements.
2. The three files in `mockups/` for the canonical visual design and responsive
   layout of their respective views:
   - `mockups/routine-list-view.html`
   - `mockups/routine-editor-view.html`
   - `mockups/current-exercise-view.html`
3. `plan.md` for architecture, sequencing, file organization, and the explicit
   implementation decisions below.

If the sources appear to conflict, preserve the behavior in `design.md` and the
look and layout in the relevant mockup. Record any unavoidable deviation in the
README rather than silently changing the requirement.

## Scope

The first release includes:

- offline local exercise, routine, block, occurrence, setting, and session data
- exercise library and exercise editor
- routine list and routine editor
- active/rest playback with pause, resume, Previous, and Next
- session recovery after navigation or reload
- full backup import/export and exercise-only import
- installable landscape-oriented PWA
- local HTTPS development and production preview for iPad testing
- responsive, touch-first, keyboard-accessible UI

It does not include accounts, a backend, synchronization, collaboration,
undo/redo, transition sounds, vibration, a CSS framework, TypeScript, or a
linting stack.

## Implementation decisions

Use these normalizations consistently in code and persisted/exported data:

- Use camelCase JavaScript property names.
- Name the routine classification field `routineType`.
- Store routine types as `yoga`, `pilates`, `strength`, and `hiit`; display them
  as Yoga, Pilates, Strength, and HIIT. The `hit` spelling in `design.md` is
  treated as HIIT.
- Routine type is independent of block and exercise type. It must never be used
  for exercise filtering or block compatibility.
- Store exercise/block types as `standing`, `sitting`, `warm-up`, `cool-down`,
  `back`, etc.
- Generate immutable IDs with `crypto.randomUUID()`.
- Normalize names by trimming, collapsing internal whitespace, and applying
  `toLocaleLowerCase('en-US')` for uniqueness comparisons. Preserve the trimmed
  user-facing capitalization separately.
- Store positions as contiguous zero-based integers and repair them within the
  same transaction after inserts, deletes, and moves.
- Production starts with an empty database. Mockup content may be placed in a
  development-only fixture module, but must never seed production data
  automatically.
- The mockups use Unicode symbols as placeholders. In the app, use semantic
  text buttons or local inline SVG icons with accessible labels; do not add an
  icon dependency.

Playback control assumptions not fully specified by `design.md`:

- Previous moves to the previous exercise's active phase and is disabled on the
  first exercise.
- Next moves to the next exercise's active phase. On the last exercise it
  completes the routine.
- Previous and Next preserve whether the session was running or paused.
- Manual navigation discards the current phase's elapsed time.

## Dependencies and project configuration

Keep the dependency set small and aligned with the design:

```json
{
  "dependencies": {
    "dexie": "^4.0.0"
  },
  "devDependencies": {
    "@sveltejs/vite-plugin-svelte": "^3.1.0",
    "@vitejs/plugin-basic-ssl": "^1.1.0",
    "svelte": "^4.2.0",
    "vite": "^5.4.0",
    "vite-plugin-pwa": "^0.20.0"
  }
}
```

Lock resolved versions in `package-lock.json`. Use Node's built-in `node:test`
runner for pure JavaScript tests rather than adding a test framework. For Dexie
tests that require real IndexedDB, create a small browser test harness served by
Vite instead of adding a database mock dependency.

Configure Vite with:

- `base: './'`
- mkcert certificate files from ignored `certs/fitprof-cert.pem` and
  `certs/fitprof-key.pem`, with `basicSsl()` only as a fresh-checkout fallback
- Svelte and Vite PWA plugins
- `server: { host: true, https, port: 5183 }`
- `preview: { host: true, https, port: 5184 }`
- PWA development support enabled
- `registerType: 'prompt'`, not `autoUpdate`, so an update can be deferred while
  a playback session is active
- Workbox navigation fallback to `index.html`
- precaching for HTML, JavaScript, CSS, SVG, PNG, and WOFF2 assets

The manifest should include:

- name `FitProf` and a concise short name
- `display: 'standalone'`
- `orientation: 'landscape'`
- relative `start_url` and `scope`
- theme/background colors matching the dark mockup shell
- local 192px and 512px PNG icons, including a maskable icon
- an Apple touch icon referenced from `index.html`

## Proposed source layout

```text
fitprof/
  index.html
  package.json
  package-lock.json
  vite.config.js
  README.md
  public/
    icons/
      icon-192.png
      icon-512.png
      icon-maskable-512.png
      apple-touch-icon.png
  src/
    main.js
    App.svelte
    styles/
      tokens.css
      global.css
      utilities.css
    constants/
      types.js
      routes.js
      limits.js
    lib/
      ids.js
      names.js
      validation.js
      duration.js
      ordering.js
      playback.js
      importExport.js
      fileDownload.js
      wakeLock.js
    db/
      database.js
      schema.js
      repositories/
        exerciseRepository.js
        routineRepository.js
        settingsRepository.js
        sessionRepository.js
        importRepository.js
    stores/
      createRouterStore.js
      createExerciseStore.js
      createRoutineStore.js
      createSettingsStore.js
      createSessionStore.js
      createDialogStore.js
      context.js
    components/
      AppShell.svelte
      TopBar.svelte
      BottomNav.svelte
      Button.svelte
      IconButton.svelte
      TextField.svelte
      SelectField.svelte
      DurationDisplay.svelte
      ProgressRing.svelte
      Modal.svelte
      ConfirmDialog.svelte
      ErrorBanner.svelte
      EmptyState.svelte
      StorageStatus.svelte
      UpdatePrompt.svelte
      ExercisePicker.svelte
      ImportPreview.svelte
    views/
      RoutineListView.svelte
      RoutineEditorView.svelte
      CurrentExerciseView.svelte
      ExerciseLibraryView.svelte
      ExerciseEditorView.svelte
      NotFoundView.svelte
    dialogs/
      SettingsDialog.svelte
      RoutineDialog.svelte
      BlockDialog.svelte
      ImportExportDialog.svelte
      ExerciseImportDialog.svelte
    test/
      browser.html
      browserTests.js
  test/
    names.test.js
    validation.test.js
    duration.test.js
    ordering.test.js
    playback.test.js
    importExport.test.js
```

Combine very small modules when that improves clarity; do not create empty
abstraction layers merely to match the tree.

## Persistence design

### Dexie schema version 1

Use separate tables so references, ordering, deletion, and imports can be
handled transactionally:

```js
db.version(1).stores({
  exercises: '&id,&normalizedName,type',
  routines: '&id,&normalizedName,routineType',
  blocks: '&id,routineId,&[routineId+normalizedName],&[routineId+position]',
  occurrences: '&id,blockId,exerciseId,&[blockId+position]',
  settings: '&key',
  sessions: '&key'
});
```

Persist these record shapes:

```js
Exercise = {
  id, name, normalizedName,
  activeSeconds, restSeconds,
  cues, type,
  createdAt, updatedAt
}

Routine = {
  id, name, normalizedName,
  routineType,
  createdAt, updatedAt
}

Block = {
  id, routineId,
  name, normalizedName,
  type, position,
  createdAt, updatedAt
}

Occurrence = {
  id, blockId, exerciseId,
  extraCues, position,
  createdAt, updatedAt
}

Setting = { key, value }

Session = {
  key: 'active',
  sourceRoutineId,
  snapshot,
  overallIndex,
  phase,
  running,
  phaseElapsedMs,
  phaseStartedAt,
  createdAt,
  updatedAt
}
```

The session snapshot should flatten playback into ordered items while retaining
context needed by the view:

```js
snapshot = {
  routine: { id, name, routineType },
  totalDurationSeconds,
  items: [{
    occurrenceId,
    block: { id, name, type, index },
    exercise: {
      id, name, activeSeconds, restSeconds, cues, type
    },
    extraCues,
    overallIndex
  }]
}
```

Repositories own Dexie transactions, referential checks, uniqueness checks,
and position normalization. Views and stores must not issue ad hoc table writes.
Use one transaction for every operation that changes more than one record.

### Referential behavior

- Deleting a routine cascades to its blocks and occurrences.
- Deleting a block cascades to its occurrences.
- Removing an occurrence never deletes its exercise.
- Deleting an exercise is blocked when any occurrence references it; return the
  names of affected routines for the UI.
- Changing a block type first checks every occurrence against the proposed
  type and returns the incompatible exercise names without mutating data.
- Reordering uses one transaction and two writes: first move the affected
  siblings to temporary negative positions, then write their final contiguous
  positions. This prevents intermediate collisions on the unique compound
  position indexes.
- Every schema upgrade is a new explicit Dexie version with an upgrade function
  and a browser-harness migration test.

## Pure domain modules

Implement and test these before building views:

### Validation

- normalized global uniqueness for exercise and routine names
- normalized per-routine uniqueness for block names
- required names and 100-character limits
- whole-number exercise durations from 0 through 3,599 seconds
- cue and extra-cue limits of 4,000 characters
- fixed exercise/block and routine-type enums
- import record and referential validation

Return structured errors such as `{ field, code, message }`; do not make views
parse thrown error strings.

### Type compatibility

`isExerciseCompatible(blockType, exerciseType)` returns true when:
- the types are equal.

Routine type is never passed to this function.

### Ordering

Provide pure helpers to insert, remove, move up, move down, and normalize
positioned records. Boundary moves are no-ops and their UI buttons are disabled.

### Duration

- Flatten occurrences in block order and occurrence order.
- Sum every active duration.
- Add rest after every item except the final item in the routine.
- Block duration includes the last occurrence's rest if another exercise follows
  in a later block.
- Format under one hour as `M:SS`, otherwise `H:MM:SS`.
- Compute elapsed and remaining routine duration from the playback snapshot.

### Playback state machine

Keep timing logic in pure functions driven by an injected `now` timestamp.
Never infer elapsed time by counting interval callbacks.

Functions should cover:

- create a paused preview at an arbitrary item
- start at the first item and run immediately
- pause and resume without losing elapsed time
- advance from active to rest or the next item
- skip zero-duration phases
- cross block boundaries
- skip the final rest phase
- catch up through multiple phases after background throttling
- Previous and Next behavior
- complete the routine
- calculate exercise and routine progress percentages

Use a short interval only to request display refreshes. Each refresh derives the
current state from the stored timestamps. Persist checkpoints on session start,
pause, resume, manual navigation, phase transition, completion, and end; a page
reload can then catch up from `phaseStartedAt`.

## State and routing

### Router

Build a small History API router store supporting:

- `/routines`
- `/routines/:routineId`
- `/exercises`
- `/exercises/new`
- `/exercises/:exerciseId`
- `/playback`

The router must:

- parse and generate routes centrally
- call `history.pushState` for app navigation
- react to `popstate`
- redirect `/` to `/routines`
- show a not-found view for invalid paths or missing records
- preserve the active session independently of route changes
- use real links where navigation semantics apply while intercepting same-origin
  clicks for client-side navigation

Settings and imports are dialogs layered over the current route rather than
standalone routes.

### Stores

Create stores through exported factory functions, then instantiate them once in
`App.svelte` and provide them through Svelte context. Keep database records as
the source of truth; stores coordinate loading, mutations, selection, and view
status.

Each async store should expose explicit `idle`, `loading`, `ready`, and `error`
states. Mutation methods return a result or structured validation error. Avoid
hidden global singletons inside modules so stores remain testable.

For autosave:

- save selects and short discrete changes immediately
- debounce valid text edits by roughly 300 ms
- flush pending valid edits before route navigation or dialog close
- retain invalid text locally and show inline validation without committing it
- expose Saving, Saved, and Save failed status in the routine editor

## Visual system from the mockups

Create global CSS custom properties from the repeated mockup values instead of
copying each mockup's CSS into components:

```css
--color-bg: #101315;
--color-bg-gradient-end: #151a17;
--color-panel: #1b211e;
--color-panel-raised: #252d29;
--color-panel-selected: #293727;
--color-line: #303a34;
--color-text: #f8faf8;
--color-muted: #96a09a;
--color-accent: #caff63;
--color-accent-ink: #15200e;
--color-rest: #ff6b66;
--color-extra-cue: #f0d79e;
--color-danger: #ff8f86;
--radius-panel: 24px;
--radius-control: 12px;
--touch-target: 44px;
```

Use a local system font stack equivalent to the mockups; do not fetch web
fonts. Implement UI-size and theme settings by overriding root custom
properties. Add complete Mocha, Granite, and High Contrast token sets while
keeping the mockup's dark/lime look as the default Granite presentation.

Shared layout characteristics:

- dark green-black gradient page background
- rounded bordered panels
- bright lime primary actions and selected states
- gold italic occurrence-specific cues
- large, high-weight titles
- compact muted metadata
- minimum 44px controls and clearly visible focus rings
- landscape layouts constrained to the viewport with scrolling inside panels
- portrait/small-window layouts stack vertically and allow document scrolling

Do not use color as the only state indicator. Include text for Active, Rest,
Paused, Complete, selected items, errors, and save state.

## View and component requirements

### App shell

- Apply settings before rendering the main content to avoid a theme/size flash.
- Provide global dialog, toast/error, update-prompt, storage-error, and active-
  session resume surfaces.
- Keep top-level navigation consistent where shown by the mockups.
- Route focus to the new view heading after navigation.

### Routine list view

Follow `mockups/routine-list-view.html`:

- iPad landscape uses a 40/60 split between a scrollable routine list and the
  selected routine preview.
- Header contains FitProf identity, offline status, and New Routine.
- Each list row shows routine name, block count, exercise count, and duration.
- Selecting a row updates the preview without navigating.
- Preview shows routine name, type, total duration, block summaries, Start, and
  Open Routine Editor.
- Footer provides Routines, Exercise Library, Settings, Import/Export, and
  exercise-only import actions.
- New Routine opens a dialog for name and routine type, validates uniqueness,
  creates the empty routine, and navigates to its editor.
- Start validates the routine and either begins playback or displays all empty-
  block/missing-reference errors.
- Starting a routine while another incomplete session exists requires explicit
  confirmation before the existing session is replaced.
- If a session exists for the selected routine, replace Start with Resume
  Session and expose End Session.
- Include loading skeletons, an empty state, import-error feedback, and a
  blocking storage-unavailable state.

Suggested components: `RoutineList`, `RoutineListRow`, `RoutinePreview`,
`RoutineSummaryRing`, and `RoutineDialog`.

### Routine editor view

Follow `mockups/routine-editor-view.html`:

- Header contains back navigation, routine name, calculated totals, editable
  routine type, Rename, and Delete.
- Use the 61/39 landscape split.
- Left pane is one continuous scroll of sticky block headers interleaved with
  their exercise occurrences.
- Each block header shows name, exercise/block type, duration, and a menu for
  rename, type change, move up/down, and delete.
- Each occurrence shows order, name, active/rest timing, extra-cue indicator,
  and boundary-aware up/down controls.
- Add Exercise opens the filtered compatible exercise picker for that block. 
  Exercises with matching type to the block are listed first, others are listed second with a different font or color.
- Clicking an occurrence selects it and updates the inspector.
- The right inspector shows exercise name, overall occurrence context, active
  and rest durations, general exercise cue, editable extra cue, Preview, and
  Remove.
- Preview creates/replaces a paused playback session only after confirmation if
  another incomplete session exists.
- Footer shows autosave status, Add Block, and Start Routine.
- Delete confirmations and incompatibility errors identify exactly what will be
  removed or what prevents the action.
- Removing an occurrence asks for confirmation only when it has nonempty extra
  cues; routine and block deletion always ask for confirmation.
- Preserve the user's outline scroll position and selected occurrence during
  non-destructive edits.

Suggested components: `RoutineHeader`, `BlockSection`, `BlockMenu`,
`OccurrenceRow`, `OccurrenceInspector`, `ExercisePicker`, and `BlockDialog`.

### Current exercise view

Follow `mockups/current-exercise-view.html`:

- Landscape uses approximately 32% for the context/timer side and 68% for
  exercise name and cues.
- The left banner shows Back, routine name, and block name above the timer.
- The timer card shows phase text, exercise time remaining, a circular exercise
  progress indicator, and a horizontal whole-routine progress indicator.
- Whole-routine progress includes readable elapsed, total, and remaining time;
  it is not represented by color or a progress bar alone.
- The cue area gives the majority of readable space to general cues and keeps
  extra cues visually distinct in gold italic text.
- Footer shows the next exercise or End of Routine, Previous, Pause/Resume,
  Next, configured timing, and overall occurrence count.
- Active uses green/lime; Rest uses red plus a Rest label and changed progress
  styling. Paused and Complete have explicit labels and appropriate controls.
- Keep timer and controls visible while long cues scroll independently.
- Back pauses a running session before navigating to the source routine.
- Acquire a wake lock while running, reacquire it after visibility changes, and
  release it when paused, complete, ended, or unmounted.
- On Complete, show End of Routine, disable inappropriate navigation, and offer
  an explicit return/end action.

Suggested components: `PlaybackContextBanner`, `ExerciseTimerCard`,
`ProgressRing`, `CuePanel`, and `PlaybackControls`.

### Exercise library and editor

No canonical mockup exists; derive these views from the same tokens and panel
language without inventing a new visual system.

Exercise Library:

- case-insensitive name filter
- list rows showing name, type, active/rest timing, and usage count
- Create Exercise action
- open an existing exercise editor
- empty, loading, and error states

Exercise Editor:

- name, active seconds, rest seconds, type, and cues
- inline validation and autosave behavior
- Delete action with referenced-routine blocking details
- clear Back navigation

### Settings and supporting dialogs

- Settings previews UI size, theme, and font changes; Save persists them and
  Cancel restores the values active when opened.
- Confirm dialogs trap focus, support Escape, identify the destructive object,
  and make the safe action visually primary.
- The exercise picker focuses its filter on open, filters by name and block
  compatibility, permits repeated additions, and stays open until explicitly
  closed.
- Dialog layouts must remain usable with the iPad on-screen keyboard visible.

## Import and export

Define schema version 1 as:

```json
{
  "schemaVersion": 1,
  "exportedAt": "ISO-8601 timestamp",
  "exercises": [],
  "routines": [],
  "blocks": [],
  "occurrences": []
}
```

Do not export settings or sessions.

### Export

- Read a consistent database snapshot.
- Serialize stable, documented field names.
- Download UTF-8 JSON as `fitprof-backup-YYYY-MM-DD.json`.
- Revoke temporary object URLs after download.

### Full restore

- Refuse while an active session exists and offer End Session first.
- Parse and validate the entire file before writing.
- Verify schema version, fields, enums, unique normalized names, references,
  positions, and limits.
- Ignore unknown fields for forward compatibility while still rejecting absent
  or invalid required fields.
- Show a preview of object counts and every validation error.
- After confirmation, replace exercises, routines, blocks, and occurrences in
  one transaction.
- Preserve the existing database if anything fails.

### Exercise-only import

- Accept either a documented exercise-import object or an exercise array; make
  the accepted shape explicit in README examples.
- Validate everything before writing.
- Match conflicts by normalized name.
- Overwrite All updates matching records in place and preserves local IDs.
- Skip Existing inserts only new names.
- Cancel writes nothing.
- Generate new local IDs for imported records that are not matched.
- Display new, conflicting, and invalid counts before confirmation.

## PWA, HTTPS, storage, and updates

- Request persistent storage after the first successful user-created write or
  from Settings; denial is nonfatal.
- Surface IndexedDB open/write failures rather than falling back to volatile
  memory.
- Register the service worker and expose update availability through a store.
- If no session is running, the user may apply an update immediately.
- If a session is running, defer activation until the session ends or the user
  explicitly confirms ending/reloading it.
- Document local certificate trust, the LAN HTTPS URL, Windows private-network
  firewall access, iPad Safari Add to Home Screen, and production trusted-
  certificate requirements in README.
- Never commit generated certificates, keys, or local certificate caches.

## Implementation phases

### Phase 1 — Project scaffold and static shell

Tasks:

- create package metadata and install the approved dependencies
- add Vite/Svelte/PWA/basic-SSL configuration
- add `index.html`, app entry point, manifest, and local icons
- create global tokens, resets, focus styles, and base responsive shell
- create a placeholder router with all routes
- add README setup, HTTPS, certificate, and iPad instructions

Exit criteria:

- development and preview servers use HTTPS and bind to the LAN
- production build succeeds
- every route renders a placeholder without a full page reload
- manifest and service worker are present in the production build
- no external font, icon, or runtime network dependency exists

### Phase 2 — Domain utilities and automated tests

Tasks:

- implement constants, ID, normalization, validation, compatibility, ordering,
  duration, and playback modules
- create `node:test` coverage for all pure requirements and edge cases
- add `npm test`

Exit criteria:

- tests cover normalization, constraints, wildcard compatibility, repeated
  exercises, boundary reordering, cross-block rest, final-rest omission, zero-
  duration phases, pause/resume, background catch-up, Previous/Next, and
  completion
- tests are deterministic by injecting IDs and timestamps where needed

### Phase 3 — Dexie repositories and browser database tests

Tasks:

- create schema version 1
- implement repository CRUD, cascades, references, reordering, and settings
- implement session checkpoint storage
- implement import transactions
- add a Vite-served browser test harness using real IndexedDB and a uniquely
  named temporary database

Exit criteria:

- repository operations cannot leave duplicate names, broken references, or
  non-contiguous ordering
- failed multi-record operations roll back
- referenced exercise deletion is blocked with routine details
- the browser harness verifies schema creation, CRUD, cascades, restore
  rollback, and a sample migration path
- test databases are deleted after the run

### Phase 4 — Stores, router, app shell, and settings

Tasks:

- implement factory stores and Svelte context wiring
- complete History API routing and not-found behavior
- build shared controls, dialogs, status, and navigation components
- implement Settings with token previews and persistence
- implement global error and storage-unavailable handling

Exit criteria:

- reload and browser Back/Forward preserve valid navigation
- settings survive reload and apply before visible app rendering
- dialogs meet keyboard/focus requirements
- active-session state remains available across route changes

### Phase 5 — Exercise library and editor

Tasks:

- implement library loading, filtering, empty/error states, and usage counts
- implement exercise creation, editing, validation, autosave, and deletion
- implement referenced-exercise blocking details

Exit criteria:

- every Exercise field and constraint is editable and persisted
- normalized duplicates are rejected without losing the typed value
- library filtering is case-insensitive
- deleting unused exercises works; deleting referenced exercises is blocked
- UI works with touch, keyboard, portrait, and landscape layouts

### Phase 6 — Routine list and routine editor

Tasks:

- implement the routine list from its mockup
- implement create, select, preview, open, rename, routine type, and delete
- implement the sticky-section routine editor from its mockup
- implement blocks, occurrences, compatibility checks, ordering, inspector,
  extra-cue autosave, and exercise picker
- implement calculated block/routine durations and start validation

Exit criteria:

- the happy paths visually match both routine mockups at 1024×768
- a routine with about seven blocks and 45 occurrences remains responsive
- routine type is editable and never affects exercise compatibility
- empty blocks are editable but prevent playback with a precise error
- reorder and delete operations are atomic and boundary controls are disabled
- the selected occurrence and scroll position remain stable during autosave

### Phase 7 — Playback and session recovery

Tasks:

- create immutable playback snapshots
- implement session start, paused preview, recovery, controls, and completion
- implement timestamp-derived exercise and whole-routine progress
- implement background catch-up and zero-duration phase skipping
- implement wake-lock lifecycle
- build the current-exercise view from its mockup

Exit criteria:

- current exercise view visually matches its mockup at 1024×768
- active, rest, paused, and complete states have text and visual differences
- pause/resume and reload preserve exact elapsed position
- background return catches up through any elapsed phases
- Previous/Next obey the decisions in this plan
- final rest is omitted and completion shows End of Routine
- leaving playback pauses it and Resume/End are available from the routine
- editing source data cannot change an existing session snapshot

### Phase 8 — Import/export and update lifecycle

Tasks:

- implement JSON export and download
- implement full restore validation, preview, confirmation, and transaction
- implement exercise-only import and conflict choices
- implement service-worker update prompt and session-aware deferral
- add user-facing storage persistence and backup guidance

Exit criteria:

- malformed or invalid files never partially change data
- successful full restore reproduces exported data and excludes settings/session
- overwrite preserves referenced local exercise IDs
- active sessions block full restore
- updates never silently reload an active class

### Phase 9 — Accessibility, responsive, and device hardening

Tasks:

- audit semantics, labels, focus order, WCAG AA contrast, and 44px touch targets
- test small/medium/large UI settings and browser text scaling
- verify cue scrolling does not move timers or playback controls
- verify loading, empty, validation, storage, import, and update error states
- test production PWA installation and offline relaunch
- remove development fixtures and debug output

Exit criteria:

- all automated and browser-harness tests pass
- `npm run build` succeeds without warnings that affect functionality
- all three canonical views match the mockup hierarchy in iPad landscape
- portrait and Windows layouts retain every action without clipping
- keyboard-only operation and dialog focus management work
- iPad Safari can trust the local certificate, install the preview PWA, launch
  standalone in landscape, and relaunch offline after caching

## Final acceptance checklist

### Data integrity

- [ ] All records use immutable IDs and normalized uniqueness fields.
- [ ] Blocks and occurrences remain contiguously ordered.
- [ ] Cascades and exercise-reference blocking behave as specified.
- [ ] Settings and session are excluded from backups.
- [ ] All multi-table mutations and imports are atomic.

### Routine authoring

- [ ] Exercises can be created, filtered, edited, and safely deleted.
- [ ] Routines can be created with an independent routine type.
- [ ] Blocks and repeated exercise occurrences can be added and reordered.
- [ ] Compatibility wildcard rules are enforced.
- [ ] General cues and occurrence extra cues are both visible in the inspector.
- [ ] Durations follow cross-block and final-rest rules.

### Playback

- [ ] Start, preview, pause, resume, Previous, Next, Back, End, and Complete work.
- [ ] Timing uses timestamps and catches up after throttling.
- [ ] Reload restores the current session accurately.
- [ ] The running session is isolated from later source edits.
- [ ] Wake lock is best-effort and safely released.

### UX and accessibility

- [ ] The three canonical views match their mockups and share one token system.
- [ ] Touch targets, contrast, labels, focus, and keyboard operation meet the
      design requirements.
- [ ] Loading, empty, validation, destructive confirmation, and storage-error
      states are implemented.
- [ ] Long cues and approximately 45-exercise routines remain usable.

### PWA

- [ ] Local development and preview use HTTPS and are reachable on the LAN.
- [ ] Manifest, icons, service worker, update deferral, and offline cache work.
- [ ] The app installs and launches standalone on iPad in landscape.
- [ ] README explains certificate trust, firewall, installation, backup, and
      production certificate requirements.

## Instructions for the implementing agent

1. Read `design.md`, `plan.md`, and all three mockups before changing code.
2. Inspect the working tree and preserve unrelated user changes.
3. Implement one phase at a time; do not create all files as empty scaffolding.
4. Keep business rules in pure modules or repositories, not in Svelte views.
5. Run the relevant tests after each phase and the complete suite before handoff.
6. Compare the three implemented canonical views with their mockups at a
   1024×768 viewport and at a portrait viewport.
7. Document any necessary deviation and its reason in README.
8. Do not modify or delete the mockups; they remain visual references.
