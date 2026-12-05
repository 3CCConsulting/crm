# CRM Backlog

Light kanban, run by the CRM Product Owner (see `CRM Product Owner Charter.md` in the CCC Claude Project).
WIP limit: 1. Only items Sarah approves move to Ready; bugs go straight to Ready.
Sizes: S (under a session), M (about a session), L (several sessions).

**Definition of Done:** code changed · test added/updated · full suite passes at 1280px and 390px · QA workbook updated (Test Results, Defects, Run history) · `?v=` bumped · pushed to main · live site checked · changed files copied to `0 - CCC\CRM` · this file updated.

## In progress

_(none)_

## Testing

### CRM-002 · Bug · S — New tab needs Connect again (D-04)
As Sarah, when I open the CRM in a new tab (e.g. from a calendar event's Open in CRM link), I want it to load my data without clicking Connect.
- [x] A new tab in the same browser loads Google data without a Connect click while the sign-in is still valid.
- [x] After the sign-in expires, the Reconnect banner still appears as today.
- [x] Disconnect in Settings signs out every tab.
- Sign-in now shared by every tab of the browser (kept in localStorage instead of per-tab sessionStorage, still the 1-hour Google token); other tabs follow Disconnect, reconnect and expiry. Passes 33/33 at both widths (test 33). Waiting on Sarah's live check: click Open in CRM in a calendar event; the new tab opens connected.

### CRM-001 · Bug · S — Calendar event left behind (D-03)
As Sarah, when I finish a follow-up or delete a contact, I want its Google Calendar event gone so my calendar only shows real follow-ups.
- [x] Marking a follow-up ✓ Done (contact page or Follow-ups page) deletes its calendar event and clears the event id.
- [x] Deleting a contact deletes its calendar event.
- [x] Clearing the next step and saving deletes its calendar event and clears the event id.
- [x] An event already deleted by hand (404/410) causes no error.
- [x] If the delete fails for another reason, the Done/delete still goes through and a message says the event couldn't be removed.
- [x] Demo mode is unchanged.
- Passes 32/32 at both widths (test 32). Waiting on Sarah's live check: push a follow-up, mark it Done, confirm the event is gone.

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

- 2026-12-04 · D-06 · Sheet rows with blank or repeated ids get a unique id on load (test 31).
- 2026-12-04 · D-05 · SETUP-GOOGLE.md: no-organization path, troubleshooting.
- 2026-12-04 · Google live check: sign-in, phone/desktop sync and Calendar passed (closes N1, N2, N5).
