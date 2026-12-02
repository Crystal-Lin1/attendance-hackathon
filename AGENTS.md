# Attendance Hackathon — Contributor Guide

## Project goal

Build an after-school attendance app in Google Apps Script during a three-day
hackathon. The project has two demonstrations that deliberately share the same
data model:

1. **Baby version:** a Google Form records a required email, automatic
   submission timestamp, and selected activity.
2. **NFC mock version:** no NFC hardware is required. A scan-simulator web page
   submits mock tag scans to the same backend.

The Google Form is the reliable fallback demo. Both paths must write attendance
to the shared `Scans` sheet/table.

### Delivery priority

- The committed MVP is the **JavaScript baby version**: Google Form attendance
  with required email, automatic timestamp, and an activity dropdown, written
  to the shared `Scans` table by Apps Script.
- Build and verify this version first. The team should have a complete working
  Form-to-Sheets demo before starting NFC work.
- The NFC simulator and related features are optional stretch work. Start them
  only if the baby version is working and time remains; they must not put the
  fallback demo at risk.

## Technology and boundaries

- **Backend/API:** Google Apps Script web app using `doGet` and `doPost`.
- **Frontend:** Apps Script HTML Service for the admin dashboard and scan
  simulator.
- **Database:** Google Sheets; one sheet tab per table.
- **Concurrency:** use `LockService` for scan writes and other read-modify-write
  operations.
- **Performance:** read/write sheet data in batches; do not issue per-row sheet
  calls in loops.
- **IDs:** use UUIDs for all entity IDs. Validate foreign-key references in
  Apps Script code because Sheets does not enforce them.
- **Configuration:** scripts are standalone projects. Read the spreadsheet ID
  from Script Properties; do not hard-code it.

Apps Script services such as `SpreadsheetApp`, `HtmlService`, `LockService`,
`PropertiesService`, `Utilities`, and `FormApp` are global runtime services;
they do not require npm runtime imports.

## MVP data model — implement this first

Keep these sheet headers and their exact meanings stable. Do not add locations,
schedules, rosters, late flags, exports, or real NFC hardware before this MVP
works end to end.

| Sheet/tab | Exact columns | Purpose |
| --- | --- | --- |
| `Students` | `id`, `name`, `email`, `nfc_tag_uid` | `email` identifies Form attendees; `nfc_tag_uid` identifies a mock NFC scan. |
| `Events` | `id`, `title` | One row per club/activity. `title` is the club name shown to users. |
| `Devices` | `id`, `event_id`, `last_heartbeat` | A reader is assigned to exactly one event. It is read-only from the user perspective. |
| `Scans` | `id`, `student_id`, `device_id`, `timestamp`, `source` | The normalized attendance record. `source` is exactly `form` or `nfc`. |

Foreign-key relationships that backend code must validate:

- `Devices.event_id` → `Events.id`
- `Scans.student_id` → `Students.id`
- `Scans.device_id` → `Devices.id`

Never store an `online` column on `Devices`. A device is online when its
`last_heartbeat` is within `HEARTBEAT_TIMEOUT_MINUTES`; otherwise it is offline.

Every event needs a virtual Form device in `Devices`, such as
`form-device-<event-id>`. This is required so a Form attendance row and an NFC
attendance row have the same shape. The event for any scan is always resolved
as `Scans.device_id` → `Devices.event_id` → `Events.id`.

## Core behavior

### Google Form path

- Form fields: required email, automatic submission timestamp, required activity
  dropdown. Do not add more fields to the MVP form.
- Populate the dropdown dynamically from `Events`. Its submitted choice must
  uniquely identify an event; use a value such as `Chess Club | evt_123`, not a
  title alone.
- Seed `Students` before testing. An unknown email is an error; do not silently
  create a student from a Form response.
- The installable `onFormSubmit` handler parses the selected event ID, finds its
  virtual Form device, validates the student/event/device, and appends one
  `Scans` row with `source: "form"`.

### NFC mock path

- The simulator selects/provides a mock tag UID and a device, then calls the
  scan endpoint.
- The scan API resolves tag UID → student, validates the device and its event,
  deduplicates, and writes a `Scans` row with `source: "nfc"`.
- Real NFC readers and hardware integration are explicitly out of scope.
- Web NFC is stretch-only and must not be required for the demo.

### Required scan policy

- Generate a UUID for every accepted scan.
- Use `LockService` around duplicate check plus append so concurrent requests
  cannot write duplicate rows.
- A duplicate is the same `student_id` and same `device_id` within 60 seconds.
  Return `duplicate` and write no row.
- An unknown Form email, unknown NFC tag UID, unknown device, or device with an
  invalid event reference returns an error and writes no row.
- Resolve a scan's club through its device; clients must never write an event ID
  directly into a `Scans` row.

### Dashboard and student history

- The dashboard shows live attendance by club/event and calculated device
  status.
- Device status is derived by comparing `last_heartbeat` with the chosen
  freshness threshold; do not store status separately.
- The student view shows scan history for a selected student.

## API contract — agree before coding screens

Person A owns endpoint behavior and must keep these payload shapes stable for
Person B. Use JSON and structured results with an explicit `ok` boolean.

| Operation | Minimum request | Minimum successful response | Required errors |
| --- | --- | --- | --- |
| NFC scan | `tagUid`, `deviceId` | `ok`, `scanId`, `studentName`, `eventTitle`, `timestamp` | `unknown_student`, `unknown_device`, `invalid_device_event`, `duplicate` |
| Heartbeat | `deviceId` | `ok`, `deviceId`, `lastHeartbeat` | `unknown_device` |
| Dashboard | none | event attendance counts and device status | — |
| Student history | `studentId` | student details and scans with resolved event title | `unknown_student` |

Before changing a response field, request field, source value, ID convention,
sheet header, or duplicate policy, coordinate with the other contributor.
Prefer adding fields over silently changing existing ones.

## Ownership and division of labor

### Person A — data layer and API

- First branch: `feat/data-api-foundation`.
- Create the four MVP sheets, exact headers, UUID generation, batched data
  helpers, and foreign-key validation.
- Seed students, events, one NFC device per event, and one virtual Form device
  per event.
- Implement `doGet`/`doPost`, NFC scan, heartbeat, dashboard-data, and student
  history operations using the contract above.
- Implement the 60-second dedupe rule, `LockService`, batch sheet operations,
  and heartbeat-derived offline status.
- Implement the Form submission handler and backend portions of `setup()`.
- Test accepted, duplicate, unknown student/tag, unknown device, and broken
  device-event reference cases before requesting review.

### Person B — interface, Form, and demo

- First branch: `feat/form-and-ui-shell`.
- Create/configure the Google Form with required email and required activity
  dropdown; document Form ID and manual settings.
- Build the HTML Service scan simulator, dashboard, and student-history UI
  against the API contract above (use temporary static fixtures until the API is
  available).
- Use API operations only; do not access Sheets directly from client code.
- Display clear success, duplicate, and error states in the simulator.
- Design demo-friendly names/events and maintain the demo script.
- Test the Form, simulator, dashboard, and student-history paths before review.

### Shared responsibilities

- Agree on the schema and API contract before implementation.
- Review `appsscript.json`, setup instructions, and deployment settings.
- Update the README when manual setup changes.
- Keep the shared demo project deployable at the end of each day.

Suggested code ownership, subject to the actual Apps Script file layout:

- Person A: backend/data/validation/setup/seed files.
- Person B: HTML templates, client JavaScript, CSS, and demo documentation.
- Both: manifest, README, schema/API-contract documentation.

Do not make cross-boundary changes without notifying the file owner.

## Git and Clasp workflow

- **GitHub is the source of truth.** Clasp only synchronizes the local repo with
  an Apps Script cloud project.
- Never edit project code in the Apps Script browser editor. Make changes in the
  local repo, commit them to Git, and then push through Clasp.
- `clasp push` overwrites the remote project and does not merge. Resolve Git
  conflicts locally before pushing.
- Every developer uses a separate standalone Apps Script dev project and a
  separate spreadsheet copy.
- The shared main Apps Script project is reserved for the final demo/deployment.
- `.clasp.json` contains a project-specific Script ID and must remain ignored by
  Git. Never commit it.
- Form settings, installable triggers, and spreadsheet data are not stored in
  Git. Recreate them through `setup()` where possible and document remaining
  manual steps in the README.

### Branches and feature-sized changes

- Split implementation into small, reviewable features. Each branch should
  deliver one coherent capability or a tightly related foundation, rather than
  mixing unrelated backend, UI, and setup work.
- Use the branch pattern `<type>/<short-kebab-case-name>`, for example:
  `feat/form-submit-handler`, `feat/seed-data`, `fix/duplicate-form-scan`, or
  `docs/clasp-setup`.
- Keep branches focused and merge them through pull requests into `main`.
- Coordinate before parallel branches change the same files, schema, or API
  contract. Prefer separate files/interfaces where practical, then integrate
  through Git and review.

### Conventional Commits

Write commit messages using Conventional Commits:

```text
<type>(optional-scope): <imperative summary>
```

Use a lowercase type and concise imperative summary. Common types for this
project:

- `feat`: add a user-facing capability or API behavior
- `fix`: correct a defect
- `docs`: documentation-only change
- `refactor`: restructure without changing behavior
- `test`: add or change tests
- `chore`: tooling, dependencies, or maintenance

Examples:

```text
feat(form): write submissions to scans
feat(data): seed demo students and events
fix(scan): reject duplicate submissions
docs: clarify clasp deployment workflow
chore: add clasp development dependency
```

Use `!` for a breaking change and explain it in the commit body, for example
`feat(api)!: rename scan request fields`. Keep each commit focused on one
logical change and review `git diff --staged` before committing.

### Local setup

The repository uses local Clasp tooling:

```powershell
npm install
npx clasp login
```

Create a personal standalone Apps Script project at `script.google.com`, copy
its **Script ID** from Project Settings, and point local `.clasp.json` at that
project. In an already populated repository, do not run `clasp clone` into the
root. Create the local `.clasp.json` and use `npx clasp pull` once only when
initially syncing that project.

Normal workflow:

```powershell
git pull
npx clasp push
```

Use the shared demo Script ID only when intentionally deploying the integrated
demo.

## GitHub + Clasp contribution workflow

Treat GitHub as the complete review and merge point. Treat Clasp as the final
deployment step only after the desired Git commit exists locally.

### One-time setup per contributor

1. Clone the GitHub repository and run `npm install`.
2. Create a personal standalone Apps Script project and a personal copy of the
   development spreadsheet.
3. Set the local `.clasp.json` Script ID to the personal project. Keep this file
   untracked.
4. In the personal project, set the spreadsheet ID in Script Properties and run
   the documented setup procedure to create sheets/triggers as needed.
5. Run `npx clasp push` only to the personal dev project while developing.

### Change and review flow

1. Start from an up-to-date `main` branch:

   ```powershell
   git switch main
   git pull --ff-only origin main
   ```

2. Create a focused branch, for example:

   ```powershell
   git switch -c feat/scan-simulator
   ```

3. Make and test the change locally. Push it to the contributor's personal Apps
   Script project with `npx clasp push` when browser testing is needed.
4. Review the staged diff before committing. Never stage `.clasp.json`, secrets,
   personal spreadsheet IDs, or generated local configuration.

   ```powershell
   git status
   git diff --staged
   git add <intended-files>
   git commit -m "Add scan simulator"
   git push -u origin feat/scan-simulator
   ```

5. Open a GitHub pull request into `main`. The other contributor reviews changes
   affecting their ownership area, especially data schema, API contract,
   manifest, setup, and UI/backend boundaries.
6. Merge the PR only after the code and documentation are coherent. Do not use
   the Apps Script browser editor to resolve code conflicts.

### Updating a branch when `main` changes

Before integrating with another contributor's work, pull the remote changes and
resolve conflicts in Git:

```powershell
git fetch origin
git switch feat/scan-simulator
git merge origin/main
```

Run the relevant checks again. If a schema or API conflict exists, decide on the
contract together before committing the resolution. Do not push either version
to the shared demo Apps Script project while the Git conflict remains unresolved.

### Deploying the shared demo project

Only one person should perform a shared-demo deployment at a time. That person
must first be on the exact integrated `main` commit that should run in the demo:

```powershell
git switch main
git pull --ff-only origin main
git status
npx clasp status
npx clasp push
```

Before the final command, verify that local `.clasp.json` points at the shared
demo Script ID, not a personal dev project. After pushing, test the deployed web
app and record the deployed commit SHA in the demo notes if practical.

Never use `clasp pull` against the shared demo project to recover browser-editor
changes: browser editing is unsupported and can overwrite valid Git history.
If the remote project differs unexpectedly, stop, preserve the evidence, and
reconcile the intended code through Git before another push.

## Delivery plan

### Day 1

- Create the two branches and confirm Git/Clasp setup for both developers.
- Person A: create/seed the four-sheet MVP and implement Form-to-`Scans`.
- Person B: configure the Form and build a UI shell from the documented API
  fixtures.
- End-of-day acceptance test: a known student submits the Form and one valid
  `form` scan appears in `Scans` using that event's virtual Form device.

### Day 2

- Complete NFC mock scan/heartbeat operations and the simulator.
- Complete dashboard and student-history views.
- End-of-day acceptance test: a seeded mock tag scan creates one `nfc` scan;
  scanning again within 60 seconds produces `duplicate` without another row;
  dashboard shows the attendance and device status.

### Day 3

- Test all error states, polish UI, seed final demo data, and rehearse the demo.
- End-of-day acceptance test: demonstrate Form attendance, simulated NFC
  attendance, duplicate prevention, device online/offline display, event
  attendance totals, and a student's history from the shared demo project.
- Do not add new features unless they fix the core demo.

## Scope control

Core deliverables are Form attendance, mock scan attendance, heartbeat-derived
device status, dashboard attendance, and student history. CSV export, late
flags, expected-vs-present rosters, and Web NFC are stretch goals. Do not let a
stretch goal jeopardize the fallback or core demo.
