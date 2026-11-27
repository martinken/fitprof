# FitProf application design

## Product goal

FitProf is an offline-first, single-user Progressive Web App for a fitness
instructor to use while preparing and teaching fitness classes. It is designed
primarily for an iPad in landscape orientation with touch-first interaction,
but it must also work well in current Windows desktop browsers. Portrait and
smaller-window layouts must remain usable even though landscape is preferred.

The app has no backend, accounts, or synchronization. All user data is stored
locally. Undo/redo and collaborative editing are out of scope.

## Technical constraints

| Area | Choice |
| --- | --- |
| Framework | Svelte 4 (v4.2.x) |
| Language | Plain JavaScript (no TypeScript) |
| Build tool | Vite 5 (v5.4.x) |
| Package manager | npm |
| Styling | Vanilla CSS, CSS custom properties, and scoped component styles |
| Database | Dexie.js 4 over IndexedDB |
| PWA | vite-plugin-pwa 0.20 with Workbox |
| Local HTTPS | @vitejs/plugin-basic-ssl 1.x (development dependency) |
| Routing | Custom store-based client-side routing |
| State | Factory-pattern Svelte stores |

Do not add a CSS framework, PostCSS, linting stack, or backend. Keep the
runtime dependency tree small. Exact dependency versions should be locked in
`package-lock.json`; before implementation, verify that the selected versions
support the minimum browser versions being targeted.

The app shell, bundled fonts, icons, and all data-management and playback
features must work without a network connection after the PWA is installed or
has loaded successfully once.

## Local HTTPS and iOS PWA testing

FitProf must use the same local HTTPS approach as the sibling Khord app. HTTPS
is required when loading the app on an iPad so Safari treats it as a secure
origin and enables service-worker and installable-PWA behavior.

Use a locally trusted mkcert certificate for development when the ignored files
`certs/fitprof-cert.pem` and `certs/fitprof-key.pem` are present. Keep
`@vitejs/plugin-basic-ssl` as a fallback for a fresh checkout that has not yet
generated local certificates. Configure Vite with the selected HTTPS options and
enable HTTPS for both the development and preview servers. The PWA plugin must
also enable its development support so service-worker behavior can be exercised
before a production build. The relevant configuration should be equivalent to:

```js
import fs from 'node:fs';
import path from 'node:path';
import basicSsl from '@vitejs/plugin-basic-ssl';

const certificatePath = path.resolve('certs/fitprof-cert.pem');
const keyPath = path.resolve('certs/fitprof-key.pem');
const hasCertificate = fs.existsSync(certificatePath) && fs.existsSync(keyPath);
const https = hasCertificate
  ? { cert: fs.readFileSync(certificatePath), key: fs.readFileSync(keyPath) }
  : true;

export default defineConfig({
  plugins: [
    ...(hasCertificate ? [] : [basicSsl()]),
    svelte(),
    VitePWA({
      // manifest and Workbox configuration
      devOptions: { enabled: true }
    })
  ],
  server: {
    host: true,
    https,
    port: 5183
  },
  preview: {
    host: true,
    https,
    port: 5184
  }
});
```

`host: true` exposes Vite on the local network so an iPad on the same trusted
LAN can reach the development machine. Development documentation must identify
the HTTPS LAN URL printed by Vite rather than directing the iPad to `localhost`.
The Windows firewall may require an inbound-network permission for Node/Vite on
private networks.

Run `mkcert -install` once on the development machine, then generate a
certificate covering `localhost`, loopback, the computer name, and the LAN IP.
Before testing installation, the mkcert CA must be trusted on each test device,
including the iPad. If the generated certificate changes, the device may need to
trust the replacement again. Generated certificates, private keys, and local
certificate caches must not be committed to source control.

This self-signed setup is only for local development and preview. Any hosted or
shared deployment must use HTTPS with a certificate trusted by the target
devices; users must not be expected to bypass a certificate warning in normal
use.

## Domain model

Every persisted entity and every exercise occurrence has an application-
generated, immutable ID. Names are user-facing identifiers, not database keys.
IDs make renaming and importing safe.

Names are trimmed before saving and must be unique within their stated scope,
case-insensitively. Empty names are invalid. For example, `Sit Ups`, `sit ups`,
and ` Sit Ups ` are the same name for uniqueness checks.

### Exercise

- `id`: immutable generated ID
- `name`: globally unique exercise name
- `activeSeconds`: non-negative whole number of seconds
- `restSeconds`: non-negative whole number of seconds after the active phase
- `cues`: free-form plain text, typically four to six short sentences
- `type`: one of `standing`, `sitting`, `warm-up`, `cool-down`, `back`, etc

Exercise names are required and limited to 100 characters. Active and rest
times are required and limited to 0 through 3,599 seconds each. Cues are
limited to 4,000 characters. A duration of zero is valid and causes that phase
to be skipped immediately.

Exercise types are an enumeration of all types the user has used.

### Exercise occurrence

An exercise occurrence represents one placement of an exercise in a block.
The same exercise may occur more than once in a block or routine.

- `id`: immutable generated ID, distinct for every occurrence
- `exerciseId`: reference to an Exercise
- `extraCues`: plain text specific to this occurrence, limited to 4,000
  characters
- `position`: explicit zero-based order within the block

Occurrence IDs are required so repeated exercises can have independent extra
cues and ordering.

### Block

- `id`: immutable generated ID
- `routineId`: reference to the owning Routine
- `name`: required name, unique within its routine, limited to 100 characters
- `type`: the same fixed enumeration used by Exercise
- `position`: explicit zero-based order within the routine
- ordered list of Exercise occurrences

A block accepts exercises of every type but prioritizes exercises that match its type. 
When adding an exercise to a block, exercises that match the block's type should be shown first. Exercises that do not matych the block's type should be shown second and in a different color or font.
Empty blocks are allowed while editing, but a routine containing an empty block cannot be started.

### Routine

- `id`: immutable generated ID
- `routinetype`: yoga, pilates, strength, hit, no relation to exercise/block type
- `name`: required globally unique name, limited to 100 characters
- ordered list of Blocks

Empty routines are allowed while editing but cannot be started.

### Settings

Settings are global and persisted to IndexedDB:

- UI size: `small`, `medium`, or `large`
- color theme: initially `mocha`, `granite`, or `high-contrast`
- font: an enumerated selection of bundled or system font stacks

The initial font choices should be System Sans and System Serif. Settings must
never depend on fetching a web font. Settings are not included in data exports
or imports.

### Playback session

A playback session contains:

- an immutable snapshot of the selected routine, its blocks, occurrences, and
  exercise fields at the time playback begins
- current block and exercise occurrence indices
- current phase: `active`, `rest`, `paused`, or `complete`
- elapsed time in the current phase
- the timestamp used to calculate elapsed time while running
- the phase that should resume after a pause

The snapshot prevents edits to the library or routine from changing a class
already in progress. Store a session checkpoint locally so an accidental page
reload can restore the session. The checkpoint is excluded from exports and is
cleared when the session is explicitly ended or the completed session is
dismissed.

### Schedule entry and routine run

A schedule entry records that one routine is planned for one local calendar
day. Multiple entries for the same routine and day are allowed. It contains an
immutable ID, a `YYYY-MM-DD` local date key, an optional routine reference, and
routine name/type snapshots so it remains readable if the routine is deleted.

A routine run is written once when a non-preview playback session reaches
Complete, or when the user explicitly ends it after reaching at least 80% of
its calculated routine progress. It contains an immutable ID, unique playback-session ID, the local
date on which playback started, start/completion timestamps, optional routine
and schedule-entry references, routine name/type snapshots, and whether it was
finished or ended early with its achieved percentage. Preview sessions and
routines ended below 80% do not create run history. Removing a schedule entry keeps
and unlinks completed run history; deleting a routine nulls calendar references
rather than erasing schedule or run records.

## Duration rules

Block and routine durations are computed from their current exercises and are
not separately persisted.

- An occurrence contributes its active time.
- It contributes its rest time when another exercise follows anywhere in the
  routine, including across a block boundary.
- The final occurrence in the routine does not contribute or play its rest
  time because no exercise follows it.
- Durations under one hour display as `M:SS`; longer durations display as
  `H:MM:SS`.

## Playback behavior

Playback follows this state machine:

1. The routine Start button validates that the routine has at least one block,
   every block has at least one occurrence, and every exercise reference is
   valid.
2. A valid routine starts at its first occurrence in the active phase with the
   timer running.
3. When active time expires, playback enters rest if rest is nonzero and
   another occurrence follows. Otherwise it advances immediately.
4. When rest expires, playback advances to the next occurrence, crossing block
   boundaries automatically, and starts its active phase.
5. After the final active phase, playback enters the complete state and shows
   `End of Routine`.

Pause freezes the displayed elapsed time. Resume continues the phase from that
point. Playback has Previous and Next controls.

Selecting an occurrence from the routine editor opens the current-exercise
view at that occurrence in a paused preview session. This avoids starting a
timer accidentally. Pressing Resume starts from the selected occurrence; it
does not play preceding occurrences.

The Back button pauses playback and returns to the routine view without
discarding the session. If an incomplete session exists, the routine view
offers Resume Session and End Session actions. Starting another routine, or
starting another preview, requires confirmation before replacing an incomplete
session.

Timer progress must be derived from timestamps rather than by counting
`setInterval` callbacks. If the browser throttles the app while it is hidden,
playback catches up to wall-clock time when it becomes active again, including
advancing through phases that elapsed in the background. Request a screen wake
lock during running playback when the browser supports it, release it while
paused or complete, and continue gracefully when it is unavailable.

Transition sounds and vibration are out of scope for the first release but the
playback design should not prevent adding them later.

## Views and interaction

### App navigation

Persistent top-level navigation provides access to Routines, Schedule,
Exercise Library, and Settings. An active or paused session remains resumable
while navigating.
Browser Back and Forward must mirror in-app navigation without losing edits or
session state.

### Schedule

The Schedule view shows a Monday-first six-week month grid with Previous,
Today, and Next controls. Each day summarizes planned routines and completed
runs. Selecting a day opens a keyboard- and touch-accessible detail view where
the user can add duplicate or different routine occurrences, mark a routine as
having been run on that date to enter older history, remove a planned
occurrence, open/start an available routine, and separately delete an erroneous
run-history record. Manually recorded runs are labeled as such and are not
linked to a playback session or schedule entry.

Completing a routine from the routine editor or another entry point marks the
earliest matching, not-yet-run schedule entry for that routine and local date
as Ran. Duplicate scheduled entries are matched in creation order. A run stays
independent only when no uncompleted matching entry remains.

Routine types use a fixed color palette: Pilates is pink, Strength blue, Yoga
violet, and HIIT orange. Normalized custom routine types map deterministically
to the remaining fixed palette. The routine type name is always shown, and
scheduled/run state uses text, borders, and checkmarks so color is never the
only indicator.

Editors autosave valid changes to IndexedDB. Invalid fields remain visible with
an inline error and are not committed. Destructive actions require
confirmation; undo is not provided.

### Routine list

The top-level routine view lists all routines and provides actions to:

- create and name a routine
- open a routine
- export or import all exercise and routine data, excluding settings and the
  current session
- import exercises from a JSON file
- open the Exercise Library and Settings

Provide clear empty, loading, import-error, and storage-error states.

### Routine editor

The routine editor shows the routine name, blocks, and exercise occurrences in
order, including calculated durations. For example:

```text
Wednesdays Class (51:21)
  Block 1 (back) (26:11)
    Sit Ups
    Crunches
    Leg Lifts
  Block 2 (standing) (25:10)
    Bicep Curls
    Jumping Jacks
```

It provides controls to:

- rename or delete the routine
- add, rename, set the type of, reorder, or delete a block
- add an exercise to a block using a text-filtered picker
- remove or reorder an exercise occurrence using up/down buttons
- edit the extra cues for an occurrence
- select an occurrence to open it as a paused playback preview
- start the routine from its first occurrence with the timer running

The exercise picker matches names case-insensitively and shows only compatible
types. Clicking a result adds a new occurrence at the end of that block and
keeps the picker open so multiple exercises can be added. The user closes the
picker explicitly.

Changing a block type is rejected if the block already contains an exercise
that would become incompatible. The UI must identify the incompatible
occurrences so the user can remove them first.

Deleting a block or routine requires confirmation. Removing an occurrence
requires confirmation only when it has nonempty extra cues. Reorder buttons are
disabled at their respective boundaries.

A routine will typically have about 7 blocks and about 45 exercises

### Current exercise

The current-exercise view shows:

- routine and block names and overall occurrence progress
- exercise name
- configured active and rest times
- general cues and occurrence-specific extra cues
- a large timer showing time remaining/progress in the current exercise, green for active, red for rest
- a large timer showing the time remaining/progress of the entire routine
- a textual and visual `Active`, `Rest`, `Paused`, or `Complete` phase label
- Pause/Resume and Back controls
- the next exercise name, or `End of Routine` for the final occurrence
- the screen realestate should allocate about
  - 50% of pixels to Cues, these have to be visible at a few feet distance
  - 10% of pixels to additional/block Cues
  - 20% timers
  - 10% exercise header
  - 10% next exercise name

Active uses green and rest uses red, but color is never the only phase
indicator. Long cues scroll without moving the timer and primary playback
controls off screen.

### Exercise Library

The library lists all exercises, provides a case-insensitive name filter, and
allows the user to create a new exercise or open an existing exercise editor.
Show an empty state with a Create Exercise action when the library has no data.

### Exercise editor

The exercise editor supports all Exercise fields and deletion. Field-level
validation is shown before saving.

An exercise referenced by any routine cannot be deleted. Instead, show which
routines use it and require the user to remove those occurrences first. Editing
an exercise updates all non-running routine views that reference it; an
existing playback snapshot is unaffected.

### Settings dialog

The settings dialog previews and saves UI size, theme, and font selections.
Cancel restores the values that were active when the dialog opened.

## Import and export

All files use UTF-8 JSON with a documented, versioned schema. An export includes
`schemaVersion`, `exportedAt`, exercises, routines, blocks, occurrences,
schedule entries, and routine runs. It
does not include settings or a playback session. Export filenames use
`fitprof-backup-YYYY-MM-DD.json`.

### Full-data import

A full-data import is a restore operation:

1. Read and validate the entire file without changing the database.
2. Show counts of valid exercises, routines, blocks, occurrences, schedule
   entries, and routine runs, plus all validation errors.
3. Warn that continuing will replace all existing exercise, routine, schedule,
   and run-history data.
4. On confirmation, replace the data in one Dexie transaction.
5. If any operation fails, roll back the entire import and keep the existing
   database unchanged.

An active session must be ended before a full restore can proceed.

### Exercise-only import

Exercise-only imports merge into the library. Match conflicts by normalized
exercise name, not by imported ID. Before making changes, show counts for new,
conflicting, and invalid records. If conflicts exist, offer:

- Overwrite all: update each matching exercise in place so existing routine
  references remain valid
- Skip existing: import only exercises whose normalized names are new
- Cancel: make no changes

Validate the entire chosen operation first, then commit it in a single
transaction. Imported IDs must not overwrite unrelated local IDs. Unknown
fields may be ignored, but missing required fields, duplicate normalized names,
invalid types, invalid durations, and malformed JSON are errors reported to the
user.

## Deletion and referential integrity

- Deleting a routine deletes its blocks and occurrences in one transaction.
- Deleting a block deletes its occurrences in one transaction.
- Removing an occurrence never deletes its library Exercise.
- Deleting a referenced Exercise is blocked as described above.
- Imports and database migrations must never leave orphaned references.
- After deletion or reordering, sibling positions are normalized to a
  contiguous zero-based sequence.

## Offline, storage, and updates

- Show a clear error when IndexedDB is unavailable or a write fails.
- Request persistent browser storage when supported, while treating denial as
  nonfatal.
- Explain in Settings that clearing browser data can erase local data and make
  the Export Backup action easy to find.
- Version the Dexie schema and perform upgrades through explicit, tested
  migrations.
- Do not activate a newly downloaded service worker while a session is running.
  Notify the user and apply the update after the session ends or after explicit
  confirmation.

## Accessibility and responsive behavior

- Meet WCAG AA contrast for every theme and state.
- Use a minimum 44 by 44 CSS-pixel target for touch controls.
- Never rely on color alone for status, validation, or enabled state.
- Provide visible focus styles, semantic controls, accessible names, and dialog
  focus management.
- Support keyboard operation on Windows, including logical tab order and Escape
  to close dialogs.
- UI size and browser text scaling must not clip timers, cues, or controls.
- Landscape is optimized for arm's-length teaching use; portrait and desktop
  layouts may reflow but must retain all functionality.

## Verification priorities

Even without TypeScript or a linting stack, automated tests should cover:

- name normalization and field validation
- exercise/block type compatibility
- block and routine duration calculations
- ordering and referential integrity
- playback transitions, pause/resume, zero-duration phases, background catch-up,
  and completion
- import validation, conflicts, atomic rollback, and schema versions
- Dexie database migrations

Manually verify installation, offline reload, update behavior, IndexedDB
persistence, wake-lock fallback, touch interaction, keyboard operation, and
responsive layouts on the supported iPad and Windows browsers. HTTPS/PWA
verification must include:

- `npm run dev` and `npm run preview` both serve HTTPS.
- The HTTPS development URL is reachable from an iPad on the same private
  network after the generated certificate is trusted.
- Safari registers the service worker and offers the expected Share → Add to
  Home Screen flow.
- An app installed from the HTTPS production-preview build launches in
  standalone landscape mode and can be relaunched with the preview server and
  network unavailable after its assets have been cached.
- Certificate warnings, service-worker registration failures, and unreachable
  LAN URLs are treated as setup failures rather than ignored during testing.
