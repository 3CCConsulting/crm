# CRM Backlog

Light kanban, run by the CRM Product Owner (see `CRM Product Owner Charter.md` in the CCC Claude Project).
WIP limit: 1. Only items Sarah approves move to Ready; bugs go straight to Ready.
Sizes: S (under a session), M (about a session), L (several sessions).

**Definition of Done:** code changed · test added/updated · full suite passes at 1280px and 390px · QA workbook updated (Test Results, Defects, Run history) · `?v=` bumped · pushed to main · live site checked · changed files copied to `0 - CCC\CRM` · this file updated.

## In progress

_(none)_

## Testing

### CRM-009b · Feature · S — Bulk delete on a Google-connected CRM (phase 2)
As Sarah, I want the same tick-and-delete on my live CRM.
- Approved 2026-12-05 (after CRM-008). Turns the phase-1 feature on for Google mode; the confirm says it removes rows from the Sheet and their calendar events.
- [x] Tick-and-delete shown on the Google-connected CRM; the confirm names the count and says it removes rows from the Google Sheet and their calendar events.
- [x] One write per tab (Contacts, Deals, Activities); each deleted contact's calendar event removed.
- Passes 37/37 at both widths (tests 35 and 37). Waiting on Sarah's live check: tick a test contact on your live CRM, Delete selected, confirm it's gone from the Sheet.

### CRM-008 · Feature · S — Pick a time for a follow-up
As Sarah, I want to set the time of a follow-up, not just the date, so calendar events land when I'll actually make the call.
- Approved 2026-12-05. Raised 2026-12-05. Today every follow-up event is 9:00 AM (config `calendar.eventTime`).
- Proposed: an optional time box next to Due; blank keeps 9:00. Adds a `nextTime` column to the Contacts tab, added at the end of the tab so existing columns don't move.
- [x] Optional Time box next to Due (contact page and New contact); blank = 9:00 AM.
- [x] Time shows on the Contacts and Follow-ups lists; follow-ups on the same day sort by time.
- [x] Google Calendar event and .ics file use the time; changing it updates an event already on the calendar.
- [x] `nextTime` column added at the end of the Contacts tab; existing columns and values don't move. Times typed into the Sheet (2:30 PM, 14:30, or a Sheets time) are read.
- [x] Done or clearing the next step clears the time.
- Passes 36/36 at both widths (test 36). Waiting on Sarah's live check: set a time on a follow-up, Add to Google Calendar, confirm the event's time.

### CRM-009 · Feature · M — Delete contacts from the Contacts list (phase 1: demo data)
As Sarah, I want to tick contacts on the Contacts page (or select all shown) and delete them without opening each one.
- [x] A checkbox on each row (doesn't open the contact) and Select all, which covers only the rows the search/filter shows.
- [x] A bar shows "N selected" with Delete selected and Clear; the confirm names the count; Cancel deletes nothing.
- [x] Deleting removes the contacts' deals and activity too.
- [x] Phase 1: demo data (the `?demo` link or the demo data source). Google-connected CRM in CRM-009b.
- Passes 35/35 at both widths (test 35). Waiting on Sarah's check in the `?demo` window.

### CRM-010 · Feature · S — Demo data for videos and screenshots
As Sarah, I want a realistic, made-up data set I can open on demand to demo the CRM to prospects, without touching my live Sheet or Calendar.
- [x] 12–15 fictional contacts, deals in all five stages, a mix of lead sources and industries, no real people or client names.
- [x] A few follow-ups due this week whatever day it's opened (plus some overdue and some later).
- [x] Opens on demand at `https://3ccconsulting.com/crm/?demo`, with no Google sign-in.
- [x] Never reads or writes the Google Sheet or Calendar, and doesn't change the device's saved data source.
- [x] Edits survive a reload in that tab; a new tab starts fresh. Settings shows a Demo mode note instead of the Google controls.
- Passes 34/34 at both widths (test 34). Waiting on Sarah's live check: open the demo link in a new window.

## Ready

_(none)_

## Backlog

### CRM-003 · Feature · L — Microsoft 365 version
As a business on Microsoft 365, I want the CRM to keep data in Excel in OneDrive and follow-ups in Outlook Calendar.
- Plan drafted 2026-12-04 (SETUP-MS365.md, `ms365.js` adapter, its own mocked tests, own live check). Open question: Sarah's MS365 plan type (business vs personal). Excel's API only works on OneDrive for Business.
- Acceptance: same functions as Google mode; same tests pattern; live check passes on desktop and phone.

### CRM-004 · Feature · M — CSV import
As a template buyer switching CRMs, I want to import my contacts from a CSV so I don't retype them.

### CRM-005 · Feature · M — Package the templates
As CCC, I want the Google Workspace and Microsoft 365 templates packaged (setup guide, neutral config, name decision) so I can sell or hand them off.
- Includes the trademark check on the working name "Tack".

### CRM-006 · Risk · M — Open risks (QA workbook, Not Covered tab)
Two devices editing at once (N3), session expiry (N4), real-phone card drag (N6), other browsers (N7), accessibility (N8), large data (N9), offline (N10), time zones/DST (N13), security review (N14).

### CRM-007 · Service · M — CRM Build service
As CCC, I want a defined way to scope a client CRM build, set it up in the client's own account, and hand it off.
- Moved from PB-05 D280 on 2026-12-05.

## Done

- 2026-12-05 · CRM-002 (D-04) · One Google sign-in covers every tab; tabs follow Disconnect, reconnect and expiry (2a8e91f, test 33). Sarah's live check passed 2026-12-05: Open in CRM from a calendar event opened the contact already connected.
- 2026-12-05 · CRM-001 (D-03) · Done, clearing the next step, or deleting a contact removes the Google Calendar event (8b0b9e2, test 32). Sarah's real-Calendar check passed 2026-12-05.
- 2026-12-04 · D-06 · Sheet rows with blank or repeated ids get a unique id on load (test 31).
- 2026-12-04 · D-05 · SETUP-GOOGLE.md: no-organization path, troubleshooting.
- 2026-12-04 · Google live check: sign-in, phone/desktop sync and Calendar passed (closes N1, N2, N5).
