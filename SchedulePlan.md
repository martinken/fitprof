# FitProf schedule view design and implementation plan

## Purpose

Add a touch-friendly monthly schedule to FitProf. The schedule shows routines
planned for each day and routines actually completed that day. A day detail
view lets the user add or remove planned routines and start a planned routine.

This document is a design and implementation handoff only. It does not change
the current application, database, source design documents, or mockups.

## Product decisions

### What is scheduled and what is run

Use two related record types rather than a single status field:

- A **schedule entry** means one routine is planned for one local calendar day.
- A **run record** means a non-preview playback session reached the Complete
  state, or was explicitly ended after reaching at least 80% of calculated
  routine progress. Starting or ending below that threshold does not create a
  run record.
- A run can optionally point to the schedule entry from which it was started.
- Multiple entries for the same routine and date are allowed because an
  instructor may teach the same routine more than once in a day.
- A scheduled routine and its linked same-day run display as one calendar item
  whose status changes from Scheduled to Ran. The underlying run details remain
  linked to that schedule entry and do not create a second visible day item.
- A routine started outside the schedule automatically completes the earliest
  matching, not-yet-run schedule entry for the same routine and local date.
  When duplicate entries exist, later runs complete them in creation order;
  runs beyond the number scheduled remain independent history.
- Exercise-preview sessions never create run history.
- A run is assigned to the local date on which its session started, even if it
  completes after midnight. The stored date key is not recalculated after a
  timezone change or backup restore.

This model preserves both intent and history. For example, a Pilates routine
scheduled Monday but completed Tuesday appears as planned on Monday and run on
Tuesday, with the two records linked in the day details.

### Day-only scheduling

The first version schedules by day, not by time. This matches the requested
month-at-a-time workflow and avoids introducing reminders, time zones, class
duration conflicts, or drag-and-drop ordering. Within a day, planned routines
are sorted by routine name and then creation time. Run records are sorted by
start time.

### Routine deletion, renaming, and type changes

- Schedule and run records contain routine name/type snapshots so calendar
  history remains readable after a routine is deleted.
- While the routine still exists, a schedule entry displays the current name
  and type. Saving a routine also refreshes its schedule-entry snapshots.
- Run records always retain the name and type used by that playback session;
  later routine edits do not rewrite history.
- Deleting a routine sets its reference to `null` in schedule and run records
  in the same transaction instead of deleting calendar history. A future
  schedule entry for a deleted routine remains visible as “Routine deleted,”
  cannot be started, and can be removed from its day.
- Routine deletion confirmation should mention the number of future schedule
  entries that will become unavailable.
- Removing a schedule entry never removes an already linked run record.
  Deleting a run record is a separate, explicitly confirmed correction action.

### Completion and restart behavior

- Every trackable playback session gets an immutable session ID, start
  timestamp, start-date key, and run-record ID when it is created.
- Persisting the transition to Complete and writing the run record happens in
  one IndexedDB transaction. The run record uses a unique session ID so reloads
  or repeated completion callbacks are idempotent.
- Timer completion, advancing past the final item, and continuing past a final
  note all count as completion. Ending an incomplete session does not.
- Restarting a completed routine creates a new session/run identity. If the
  original came from a schedule entry, the new run may retain that source link;
  the day detail then shows that the scheduled routine was run more than once.

## Information architecture and routes

Add Schedule as a top-level destination alongside Routines and Exercises.

| Route | Behavior |
| --- | --- |
| `/schedule` | Open the current local month. |
| `/schedule/YYYY-MM` | Open a specific month. |
| `/schedule/YYYY-MM-DD` | Open that month with the selected day detail visible. |

The day route makes selection deep-linkable and lets browser Back close the day
detail. Previous/next month navigation updates the route, so Back and Forward
also restore month navigation. Invalid dates go to the existing not-found view.

Update both desktop and portrait/mobile navigation. Schedule should appear
between Routines and Exercises. The mobile footer becomes a four-column layout:
Routines, Schedule, Exercises, Settings.

## Monthly schedule design

### Layout

Use the existing FitProf panel, typography, focus, and control language. No new
visual framework is needed.

The schedule view contains:

1. A header with the month/year, Previous month, Today, and Next month.
2. A compact legend that explains routine-type color and the separate
   Scheduled and Run indicators.
3. A Monday-through-Sunday calendar grid. Always render six weeks so the
   layout does not jump between months; spillover days are muted but usable.
4. A loading state, storage-error state with retry, and a useful empty-month
   message that does not hide the calendar.

Each day is one large semantic button inside a calendar table cell. Its
accessible name includes the full date and counts, for example “Tuesday,
August 18, 2 scheduled routines, 1 completed run.” The cell shows:

- day number and a visible Today label when applicable;
- up to three routine pills at iPad landscape sizes;
- a `+N more` summary when the cell cannot show every item;
- a dashed/outlined calendar indicator for scheduled-only entries;
- a checkmark plus “Run” text for completed runs;
- a count such as `Run ×2` when linked multiple runs would otherwise repeat
  the same routine pill.

Color is not the status signal: text, checkmarks, borders, and accessible names
distinguish scheduled and completed items.

At 1024×768, the full seven-column month must fit without horizontal scrolling.
In iPad portrait it remains a seven-column grid with shorter pills and
truncation. At phone-width/small Windows layouts, the grid may horizontally
scroll with sticky weekday headings; day selection and every action remain
available. The selected-day detail becomes a near-full-screen sheet in
portrait and a centered modal in landscape.

### Day detail

Selecting a day opens a URL-backed `DayScheduleDialog` while leaving the month
visible behind it. It contains:

- full date and counts;
- a Planned section with each individual schedule entry;
- a Run history section with completion/start time and any link back to a
  planned entry;
- Start, Open routine, and Remove actions for an available planned routine;
- Open routine for a run whose source routine still exists;
- a separately confirmed “Delete run record” correction action;
- an Add routine action and filterable routine picker.

The routine picker lists routine name, type swatch and text label, duration,
and exercise count. Each result offers Schedule and Mark run actions. Schedule
adds one planned entry; Mark run adds an independent, manually recorded run on
the selected date so older history can be entered. Both keep the day detail
open, and repeating either action adds another occurrence. When there are
no routines, show a Create routine action that routes to the current routine
creation workflow rather than offering an invalid schedule record.

Starting a planned routine uses the existing incomplete-session replacement
confirmation. It also carries the selected schedule-entry ID into the new
session. A deleted or otherwise missing routine has no Start/Open actions and
is labeled clearly.

The dialog must use native dialog semantics consistent with current FitProf
dialogs, restore focus to the selected day, trap focus while open, close on
Escape, and keep all touch targets at least 44×44 CSS pixels.

## Routine type colors

Routine types are user-extensible in the current application, so color cannot
be implemented as a finite enum validation. Use a fixed, application-owned
palette and a pure mapping function.

### Fixed palette

| Color key | Fixed hue | Built-in assignment |
| --- | --- | --- |
| `pink` | `#E879B0` | Pilates |
| `blue` | `#5B8DEF` | Strength |
| `violet` | `#9B7CF4` | Yoga |
| `orange` | `#F59E5B` | HIIT |
| `teal` | `#35B8A0` | Custom-type pool |
| `yellow` | `#D5B449` | Custom-type pool |
| `red` | `#E16D6D` | Custom-type pool |
| `cyan` | `#4AA8C7` | Custom-type pool |

`routineTypeColorKey(type)` first normalizes the type exactly as existing type
utilities do. It returns the named built-in assignment or hashes the normalized
custom type deterministically into the four custom slots. Therefore every
Pilates item is pink, every Strength item is blue, and a custom type keeps the
same color across reloads and devices without storing user preferences.
Collisions are acceptable because the type name remains visible.

Expose the palette as CSS custom properties. The fixed hue is used for a dot,
left edge, and focus-safe outline; normal theme text remains on the existing
panel/raised surfaces. A subtle tint may be produced with `color-mix`, but raw
palette colors must not be used as small text backgrounds unless contrast is
verified. High-contrast and color-vision-deficiency checks are required, and
the type name must always accompany color in the day detail and legend.

## Domain and persistence design

### Date utilities

Add `src/domain/calendar.js` with pure utilities for:

- strict `YYYY-MM` and `YYYY-MM-DD` validation, including leap years;
- converting a local `Date`/timestamp to a date key without UTC slicing;
- parsing a date key via numeric `new Date(year, monthIndex, day)` values (never
  `new Date('YYYY-MM-DD')`, which can shift the day through UTC parsing);
- month start/next-month keys and a Monday-first six-week grid;
- previous/next month keys;
- locale-aware display labels using `Intl.DateTimeFormat`;
- an inclusive visible-grid range for one IndexedDB range query.

Use local noon when constructing dates for formatting to avoid daylight-saving
midnight edge cases. Persist date keys as the source of truth.

Add `src/domain/routine-colors.js` for the fixed palette metadata and pure type
mapping. Keep both modules independent of Svelte and IndexedDB.

### Dexie version 4

Add these stores without transforming existing records:

```js
scheduleEntries: '&id,dateKey,routineId,[dateKey+routineId],createdAt'
routineRuns: '&id,&sessionId,dateKey,routineId,scheduleEntryId,startedAt,completedAt'
```

Existing version 1–3 migrations must remain unchanged; version 4 declares the
complete current schema plus the two new tables.

#### Schedule entry record

```js
{
  id,                       // immutable application-generated ID
  dateKey,                  // local YYYY-MM-DD
  routineId,                // existing routine ID, or null after deletion
  routineNameSnapshot,
  routineTypeSnapshot,
  createdAt,                // ISO instant
  updatedAt                 // ISO instant
}
```

#### Routine run record

```js
{
  id,                       // predetermined by the session
  sessionId,                // unique; makes completion recording idempotent
  dateKey,                  // local date on which playback started
  routineId,                // existing routine ID, or null after deletion
  routineNameSnapshot,
  routineTypeSnapshot,
  scheduleEntryId,          // nullable; null if schedule entry is removed
  startedAt,                // ISO instant
  completedAt               // ISO instant
}
```

The schedule repository should provide:

- `listRange(firstDateKey, lastDateKey)` returning entries and runs in a
  bounded query, grouped by date in the service/domain layer;
- `getDay(dateKey)`;
- `add(dateKey, routineId)` with strict date/routine validation and snapshots;
- `remove(entryId)` in a transaction that also nulls matching run links;
- `removeRun(runId)` with no effect on a linked schedule entry;
- `recordCompletion(session, completedAt)` idempotently;
- `futureReferenceCount(routineId, todayKey)` for routine-delete messaging.

All writes validate IDs, normalized routine types, ISO timestamps, and strict
date keys outside Svelte components. Query only the 42-day visible calendar
range, not the entire history.

Update routine persistence so:

- saving/renaming/retyping a routine refreshes its schedule-entry snapshots;
- deleting a routine, blocks, and occurrences also nulls `routineId` on its
  schedule entries and run records in the same Dexie transaction;
- schedule history cannot introduce broken required references.

### Session integration

Extend routine sessions with:

```js
{
  id,
  mode: 'routine' | 'preview',
  startedAt,
  dateKey,
  runRecordId,              // null for previews
  scheduleEntryId           // null for ad hoc runs/previews
}
```

`buildRoutineSession` should accept `mode` and `scheduleEntryId`, validate that
the schedule entry belongs to the routine, and derive tracking metadata.
Existing editor preview calls must explicitly use `mode: 'preview'`; normal
Start actions use `mode: 'routine'`.

Move completion persistence into a session service/repository operation rather
than embedding the rule in `PlaybackView.svelte`. That operation atomically
saves the completed session checkpoint and its run record. Every path that can
enter Complete calls the same operation. Existing non-complete checkpoint
saves remain unchanged.

Older version-3 session checkpoints will not contain tracking metadata. Treat
them as untracked legacy sessions: they remain resumable but do not create a
run record. Do not infer IDs or dates during database migration.

## Backup and restore

Schedule and run history are user data and must be backed up. Increase the JSON
export schema to version 4 and add `scheduleEntries` and `routineRuns` arrays.

- Versions 1–3 remain importable and produce empty schedule/run arrays.
- Version 4 validates unique IDs/session IDs, date keys, timestamps, snapshots,
  optional routine references, and optional schedule-entry references.
- A non-null routine reference must resolve to an imported routine. A non-null
  schedule reference must resolve to an imported schedule entry.
- Full restore validates everything before writing, then replaces exercises,
  routines, blocks, occurrences, schedule entries, and runs in one transaction.
- Exercise-only import continues to ignore all non-exercise arrays.
- Export reads a consistent transaction snapshot across all six user-data
  tables.
- Settings and active session checkpoints remain excluded.
- The data dialog adds scheduled and run-history counts and updates its copy to
  explain that full restore replaces calendar history too.

This is a deliberate extension of the current documented backup shape. During
implementation, update `design.md`, `README.md`, and the data-dialog wording to
make schema version 4 and calendar-history behavior authoritative. Do not edit
the canonical HTML mockups unless separately requested; no schedule mockup
currently exists.

## Proposed files and changes

### New files

- `src/domain/calendar.js` — date validation, month grid, and local date keys.
- `src/domain/routine-colors.js` — fixed palette and deterministic mapping.
- `src/services/schedule-service.js` — grouping/merging and session-completion
  orchestration outside views.
- `src/views/ScheduleView.svelte` — monthly calendar and routed day selection.
- `src/components/DayScheduleDialog.svelte` — day details, picker, and actions.
- `tests/calendar.test.js` — date/month grid and color mapping tests (or split
  colors into a small `routine-colors.test.js`).
- `tests/schedule-service.test.js` — grouping, merging, and completion rules.

### Existing files to update during implementation

- `src/data/database.js` — Dexie version 4 and new tables.
- `src/data/repositories.js` — schedule repository and routine save/delete
  integrity.
- `src/domain/playback.js` and `src/services/session-service.js` — session
  identity, preview mode, schedule source, and completion persistence.
- `src/domain/constants.js` and `src/styles/tokens.css` — palette metadata/tokens.
- `src/app/router.js`, `src/App.svelte`, and `src/components/AppShell.svelte` —
  routes, view selection, and navigation.
- `src/views/RoutineListView.svelte`, `src/views/RoutineEditorView.svelte`, and
  `src/views/PlaybackView.svelte` — explicit session modes, scheduled start,
  and centralized completion writes.
- `src/domain/import-export.js`, `src/services/backup-service.js`, and
  `src/components/DataDialog.svelte` — schema version 4 backup/restore.
- `src/testing/db-harness.js` — real IndexedDB migration and repository checks.
- `tests/router.test.js`, `tests/playback.test.js`,
  `tests/session-service.test.js`, and `tests/import-export.test.js` — expanded
  unit coverage.
- `design.md` and `README.md` — user-facing and source-of-truth updates only
  when implementation begins.

## Implementation sequence

### Phase 1 — Pure calendar and color rules

1. Implement strict local date/month helpers and six-week grid generation.
2. Implement the fixed palette and deterministic custom-type mapping.
3. Add unit tests for leap years, month/year boundaries, DST-adjacent dates,
   invalid routes/date keys, built-in mappings, normalization, and stable custom
   mappings.

Exit criteria: pure tests pass; no component performs date parsing or hashes
routine types independently.

### Phase 2 — Database, repository, and backup integrity

1. Add Dexie version 4 and both tables.
2. Implement validated schedule/run repository operations and bounded queries.
3. Extend routine save/delete transactions for snapshot and nullable-reference
   behavior.
4. Upgrade backup schema and atomic restore.
5. Extend unit tests and the real IndexedDB harness, including migration from a
   populated version-3 database.

Exit criteria: duplicate same-day schedules are supported; run completion is
idempotent; deletion preserves history without dangling non-null references;
old backups import with empty calendar data; failed restores roll back all six
tables.

### Phase 3 — Routes, navigation, and static schedule UI

1. Add and test the three schedule routes.
2. Add Schedule to desktop and mobile navigation.
3. Build the responsive six-week month grid using current design tokens.
4. Add loading, empty, unavailable, and overflow states.
5. Add the URL-backed day detail dialog and routine picker.

Exit criteria: route/Back/Forward behavior is predictable; the full month is
usable at 1024×768 and portrait; touch targets, focus, labels, and keyboard
operation meet existing requirements.

### Phase 4 — Scheduling and playback completion

1. Connect add/remove/open/start actions to the schedule repository.
2. Add session identity/mode/source metadata.
3. Mark editor previews explicitly and keep them out of run history.
4. Route every Complete transition through atomic, idempotent completion
   persistence.
5. Implement restart with a new run identity.
6. Merge same-day linked schedule/run display records in the schedule service.

Exit criteria: a planned routine can be started from its day; completed normal
sessions appear once; preview and abandoned sessions do not; reload at Complete
does not duplicate a run; an across-midnight run appears on its start date.

### Phase 5 — Visual, accessibility, and documentation hardening

1. Compare schedule styling with all three canonical mockups for visual-system
   consistency without modifying those mockups.
2. Verify palette visibility and WCAG AA status cues in every theme.
3. Test long routine names, many entries, custom types, deleted routines,
   same-day duplicates, empty databases, and storage failures.
4. Update `design.md`, `README.md`, backup UI copy, and harness instructions.
5. Run all automated, build, browser-harness, PWA/offline, iPad landscape,
   iPad portrait, and current Windows-browser checks.

Exit criteria: all verification below passes and the feature remains completely
usable offline.

## Verification matrix

### Automated unit tests

- strict month/date parsing and invalid-date rejection;
- leap day, December/January navigation, Monday-first grid, and six rows;
- local date keys do not shift through UTC conversion;
- fixed built-in colors and stable normalized custom colors;
- schedule route matching and not-found behavior;
- schedule/run grouping for same-day and different-day links;
- preview, abandoned, normal completion, final-note completion, manual Next,
  restart, reload/idempotency, and across-midnight completion behavior;
- schema v1–v4 import compatibility and version-4 validation.

### Real IndexedDB harness

- version-3 to version-4 migration preserves all existing data;
- add, duplicate add, range query, and individual remove;
- remove schedule entry nulls run linkage without deleting the run;
- routine rename refreshes schedule snapshots but not run snapshots;
- routine delete nulls references and preserves readable calendar records;
- one session creates at most one run record;
- six-table restore is atomic and rollback-safe.

### Manual browser/device checks

- 1024×768 iPad landscape shows the full month and useful pills without scroll;
- iPad portrait and narrow Windows layouts retain all days and actions;
- mouse, touch, keyboard, Escape, focus return, screen-reader labels, browser
  Back/Forward, and browser text scaling work;
- all themes provide readable type marks and non-color status distinctions;
- month cells handle zero, one, three, and many routines without overlap;
- schedule, completion history, backup/restore, reload, PWA update, and offline
  relaunch work without a network connection;
- storage failures show actionable errors and do not claim a schedule or run was
  saved when it was not.

### Required commands

```sh
npm test
npm run build
npm run dev
```

With the development server running, execute the IndexedDB harness at
`https://localhost:5183/db-harness.html`. Also verify the production PWA through
`npm run preview` on port 5184.

## Acceptance criteria

- Schedule is a persistent top-level view with previous, next, and Today month
  navigation.
- Every visible day accurately summarizes planned routines and completed runs.
- A user can add the same or different routines to a day and remove one planned
  occurrence at a time.
- A planned routine can be opened or started directly from the day detail.
- Completed non-preview sessions are recorded exactly once and remain readable
  after routine edits or deletion.
- Pilates is always pink, Strength always blue, Yoga always violet, HIIT always
  orange, and every normalized custom type has a stable palette color.
- Color is never the only indicator of routine type or run status.
- Calendar data is local-only, works offline, survives reload, and is included
  in full backups/restores but not in exercise-only imports.
- The implementation preserves touch, keyboard, responsive, storage-error,
  PWA-update, and active-session behavior already required by FitProf.
