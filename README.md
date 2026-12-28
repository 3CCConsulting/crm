# Small-business CRM (static, Google Workspace–backed)

A pipeline CRM that runs as a static web page (GitHub Pages or any web host) and keeps the data in the user's own Google Sheet and Google Calendar.

- **Pipeline board:** drag deals Lead → Discovery Call → Proposal Sent → Won / Lost. On a phone, drag by the ⠿ handle or use the stage menu on each card. Dropping on Lost asks why.
- **Contact pages:** details, lead source, industry, referral source, email opt-in, a dated activity log, linked deals, and one **next step** with a due date.
- **Follow-ups:** what's overdue, what's due this week (Mon–Sun), what's coming up, and open deals with no next step. One tap pushes a follow-up to Google Calendar (9:00, 15 min, pop-up reminder), or downloads an `.ics` file in demo mode.
- **Forecast:** weighted pipeline (value × win chance), open pipeline, won this month/quarter, win rate, next 3 months by expected close, deals past their close date, lost reasons, customers and won money by lead source. Retainers count monthly amount × months.
- **CSV export:** contacts, deals, activity log. Excel-safe (UTF-8 BOM, formula guard).
- Works on phones (bottom tab bar, swipeable board) and desktops.

## Files
| File | What it is |
|---|---|
| `index.html` | Page shell |
| `config.js` | **This copy's settings**: name, logo, colors, stages, dropdown lists, Google Client ID |
| `config.example.js` | Neutral template settings. Preview with `?config=example` |
| `app.js` | The app |
| `google.js` | Google Sheets + Calendar connection |
| `sample-data.js` | Made-up demo data |
| `styles.css`, `assets/` | Styling, fonts, logo |
| `SETUP-GOOGLE.md` | One-time Google setup, step by step |

## Make a copy for another business
1. Run `python3 tools/build_template.py`. It builds `dist/crm-template/` and a zip from the same app files, with the neutral config as `config.js`, no CCC logo or fonts, and its own `README.md` and `SETUP.md` (sources in `template/`). The build stops if any CCC-specific text is left in.
2. Give the business the zip. `SETUP.md` walks them (or me, on a CRM Build) through GitHub Pages, their own Google Cloud project and Client ID, and an install checklist.
3. Data stays in their account. Whoever hosts the code never sees it.

## Where data lives
- **Demo mode:** in the browser on that one device (localStorage). Good for trying it out. Not synced, and clearing the browser wipes it.
- **Google mode:** a Google Sheet with tabs `Contacts`, `Deals`, `Activities`, `Settings`, created by the app in the user's Drive. Access uses the `drive.file` scope, so the app can only see files it created or files the user picked in it. A second person picks the shared Sheet once with *Use a Sheet someone shared with me* in Settings.

## Tests
A 45-case Playwright suite runs each case at 1280px and 390px (touch). It covers drag-and-drop, lost reasons, forecast math, follow-up buckets, CSV and `.ics` output, the Google flow against mocked APIs (including hand-typed Sheet rows with blank or repeated ids, removing calendar events, staying connected across tabs, the demo link, bulk delete, follow-up times, bulk mark-done on Follow-ups, using a shared Sheet and losing access to it, and the template package build), persistence, and HTML escaping.

## Demo link
Open `https://3ccconsulting.com/crm/?demo` for made-up sample data in that tab only (a "Sample data" banner shows on every page), with no Google sign-in. It never touches your Google Sheet or Calendar, and a new tab starts fresh. Add `&config=example` for the neutral template look.
