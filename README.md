# FitProf

FitProf is an offline-first routine planner and exercise coach designed for iPad landscape use, with responsive portrait layouts.

## Local development

```sh
npm install
npm run dev
```

Vite serves the app over HTTPS on port `5183` and listens on the local network. Allow Node/Vite through Windows Firewall on private networks if another device cannot connect. FitProf uses a locally trusted mkcert certificate when `certs/fitprof-cert.pem` and `certs/fitprof-key.pem` exist. The certificate and private key are ignored by Git and must never be committed.

One-time HTTPS setup (PowerShell):

```powershell
mkcert -install
New-Item -ItemType Directory -Force certs
mkcert -cert-file certs/fitprof-cert.pem -key-file certs/fitprof-key.pem localhost 127.0.0.1 ::1 <computer-name> <lan-ip>
```

Replace `<computer-name>` and `<lan-ip>` with the names shown by `hostname` and `ipconfig`. If `mkcert` is installed through Chocolatey but is not on PATH, use `C:\ProgramData\chocolatey\bin\mkcert.exe`. `mkcert -install` adds its local CA to the Windows user trust store; the iPad also needs the CA installed and enabled in **Settings → General → VPN & Device Management** and **Settings → General → About → Certificate Trust Settings**. If the certificate files are absent, Vite falls back to the basic-SSL development certificate.

These certificates are for local development only. A deployed copy needs a certificate issued by a trusted certificate authority and normal HTTPS hosting; never distribute or reuse the development private key. Test the installed app once while online so its offline cache is populated, then relaunch it without network access to verify the device-specific PWA setup.

On the computer, get the exact current root CA:
mkcert -CAROOT
Send the rootCA.pem from that folder to the iPhone.

Remove the old certificate profile:
Settings → General → VPN & Device Management

Reinstall the new rootCA.pem, then enable trust:
Settings → General → About → Certificate Trust Settings
Apple requires this separate trust step. (Apple)

## Install and update the app

Open FitProf in Safari on an iPad or iPhone, choose **Install FitProf**, and follow the displayed **Share → Add to Home Screen** instructions. On supported desktop and Android browsers, the same button opens the browser's native installation prompt. Launch the installed app from its Home Screen icon.

FitProf checks for updates when it starts, returns to the foreground, reconnects to the internet, and once an hour while open. When an update is ready, choose **Update now** in the prompt. You can also use **Settings → Install & updates → Check for updates** at any time. There is no need to delete and reinstall the Home Screen app. Updates remain deferred while a coaching session is active so a class is not interrupted.

## Checks

```sh
npm test
npm run build
npm run preview
```

Open `https://localhost:5183/db-harness.html` while the development server is running to execute the real-browser IndexedDB checks. A successful run reports schema, CRUD, cascade, rollback, and migration checks and deletes its temporary databases. The production preview server uses `https://localhost:5184`.

The app stores all routines, exercises, settings, and the active session in IndexedDB. Export data regularly from Settings if it is important to you.

## Schedule and run history

Open **Schedule** to view one month at a time. Select a day to add one or more
routines, remove a planned routine, or start it directly. Duplicate entries are
allowed when the same routine is taught more than once in a day.

When adding a routine to a day, choose **Schedule** to plan it or **Mark run** to
add it directly to that day's run history. This can be used to enter classes
taught before FitProf began tracking playback. Manually recorded runs are
labeled in the day details and can be deleted individually if entered by
mistake.

When a normal playback session reaches **Complete**, FitProf records the run on
the local date the session started. If class ends early, explicitly ending the
session also records it once at least 80% of the calculated routine progress has
been reached; the run history shows the achieved percentage. Exercise previews
and sessions ended below 80% are not recorded. Schedule entries and completed-
run history are included in full JSON backups; settings and the active playback
checkpoint are still excluded.

It does not matter where playback was started. When that routine is scheduled
for the session's date, FitProf marks the earliest matching scheduled entry as
**Ran**. If it was scheduled multiple times, successive runs complete those
entries in order; extra runs remain separate history.

Routine types have consistent schedule colors: Pilates is pink, Strength blue,
Yoga violet, and HIIT orange. Custom routine types receive a stable color from
the remaining fixed palette. Labels and status icons remain visible so the
calendar does not rely on color alone.

## Paste exercises from Google Sheets

Open **Settings → Import data → Paste spreadsheet**. In Google Sheets, copy a range containing a header row followed by one exercise per row, then paste it into FitProf and select **Review pasted rows**. Required columns are `type`, `name`, `active time`, `rest time`, and `cues`. Header aliases such as `exercise name`, `work`, `rest seconds`, and `instructions` are also accepted.

Active and rest times may be whole seconds, `M:SS`, or `H:MM:SS`. Exercise and block types are not fixed: FitProf builds the type list from existing exercises and blocks, and an imported custom type is available immediately afterward. Common forms such as `warmup`, `cooldown`, and `seated` are normalized automatically. Blocks accept exercises of every type; their type is used to show exact matches first in the exercise picker. FitProf validates every row and previews name conflicts before importing. Invalid rows prevent the entire import; existing-name conflicts can be skipped or overwritten while preserving the local exercise ID used by routines.

When creating or editing an exercise or block, use its type selector to choose any current type or select **Create new type…** and enter a new one. A custom type remains in the shared list while at least one exercise or block uses it.
