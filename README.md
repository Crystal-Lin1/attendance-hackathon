# After-School Attendance

A Google Apps Script app that records after-school club attendance in Google Sheets and lets staff review it.

> **Temporary project:** this project uses Google Forms, as a stopgap until NFC attendance works. 

## Features

- **Check-in:** each room has its own Google Form, opened by QR code.
- **Sync:** responses from all rooms are collected into one Sheet every 5 minutes. After the initial import, each run fetches only new responses.
- **Admin dashboard:** filters attendance by date, room, and activity; shows check-in trends, activity shares, room totals, and student history.
- **Student history:** shows an individual student's past attendance.
- **Room and club setup:** rooms and their clubs are listed in the Sheet and used to build the forms.

## How it works

1. A student submits the form for their room.
2. `syncResponses` imports all existing responses on its first run, then appends new responses from all room forms. It skips scheduled runs outside 6am-7pm New York time.
3. The dashboard and student history read from the Sheet.

## Data

| Tab | Columns (data starts on row 2) |
| --- | --- |
| Student roster (detected by its headers; tab name can vary) | `LastName`, `FirstName`, `Student DOE Email` |
| `Rooms` | `Room Number`, `Form Link`, `Edit Link`, `QR Code` (master QR doc link in G1) |
| `Clubs` | `Room`, `Clubs` |
| Responses (tab name set by `CONFIG.RESPONSES_TAB`) | `Timestamp`, `Email Address`, `Room Number`, `Activity/Club`; hidden `Response ID` column is used for deduplication |

The dashboard uses student email only to match a response to the roster. It displays student names, not emails or OSIS numbers. Responses with no activity are still counted as check-ins and appear as **No activity selected** in activity breakdowns. Teacher records are not included in attendance summaries because response rows do not identify a teacher.

## Getting started

### Requirements

- A Google account
- A Google Sheet with the tabs above
- A template Google Form

### Projects

The main script is attached to the main Sheet. For development, each person uses their own standalone script and copy of the Sheet. The Sheet menu only works in the attached script, so run functions from the editor in dev.

### Installation

1. Fill in the room column of `Rooms`, plus `Clubs` and `Students`. In a dev copy, first clear the old links in `Rooms`.
2. Open the script editor (main: **Extensions > Apps Script**; dev: a new project at script.google.com).
3. Copy the code files from this repo into the editor, including `config.js`.
4. In `config.js`, set the non-sensitive configuration values:

   | Setting | Value |
   | --- | --- |
   | `CONFIG.TITLE_PREFIX` | Prefix for created form titles |
   | `CONFIG.ROOMS_TAB` | Name of the rooms tab |
   | `CONFIG.CLUBS_TAB` | Name of the clubs tab |
   | `CONFIG.RESPONSES_TAB` | Name for the generated responses tab |

5. In **Project Settings > Script Properties**, set `SPREADSHEET_ID` to the Google Sheet ID and `TEMPLATE_FORM_ID` to the template Google Form ID.
6. Run these in order and approve the permission prompts:

   | Function | What it does |
   | --- | --- |
   | `createRoomForms` | Creates and publishes a form for each room |
   | `updateClubChoices` | Fills each form's club list; rerun after editing `Clubs` |
   | `makeQrDocs` | Makes a QR doc per room and a master doc |
   | `syncResponses` | Imports all responses once, then syncs new ones |
   | `rebuildResponses` | Reimports all responses and replaces the Responses tab |
   | `enableAutoRefresh` | Starts the 5-minute sync |

7. On the **Triggers** page, turn on failure emails for the sync.

In the main project, only one person should run `enableAutoRefresh`. It uses a project-wide Script Property to prevent later calls by other accounts from creating another trigger. Apps Script only exposes triggers owned by the current account, so remove any existing triggers owned by other accounts manually before setting up auto-refresh.

## Known limitations

- One broken edit link stops the whole sync.
- `rebuildResponses` replaces the Responses tab; avoid manual edits there.
- QR codes come from api.qrserver.com, which receives the form links.
- Sync time has not been tested with all forms (about 37 planned).

## Contributing

**Clasp (allows version control) does not work for this project due to NYCDOE restrictions.** Move code between this repo and Apps Script by copy-paste.

1. Branch from `main`: `feat/...`, `fix/...` or `docs/...`.
2. Test in your dev project, then copy your changes into the branch the same day.
3. Use [Conventional Commits](https://www.conventionalcommits.org/): `<type>: <summary>`, with types such as `feat`, `fix`, `docs`, `refactor` and `chore`. Example: `feat: add student search`.
4. Open a pull request for the other person to review.
5. After merging, one person copies the files into the main project. Don't edit code there directly. If the dashboard is a web app, deploy a new version too.

Never commit spreadsheet IDs, form IDs, edit links or real student data.