# CRM Backlog

Light kanban, run by the CRM Product Owner (see `CRM Product Owner Charter.md` in the CCC Claude Project).
WIP limit: 1. Only items Sarah approves move to Ready; bugs go straight to Ready.
Sizes: S (under a session), M (about a session), L (several sessions).

**Definition of Done:** code changed · test added/updated · full suite passes at 1280px and 390px · QA workbook updated (Test Results, Defects, Run history) · `?v=` bumped · pushed to main · live site checked · changed files copied to `0 - CCC\CRM` · this file updated.

## In progress

### CRM-007 · Service · M — CRM Build service
As CCC, I want a defined way to scope a client CRM build, set it up in the client's own account, and hand it off.
- Moved from PB-05 D280 on 2026-12-05. Approved to Ready 2026-12-09.
- First deliverable (approved 2026-12-09): a blank one-page CRM Build Plan, a fillable PDF the client signs before setup, attached to the signed pilot terms as a schedule. The CRM PO builds the blank template; Sales & Client Delivery fills it in per client.
- Pilot version only. Google Workspace only until CRM-003 is done. Standard fields only until "add a field" is confirmed doable for one client without changing Sarah's CRM.
- Must match MKT-08 pilot terms: $375 refundable until setup starts, $375 at handoff; "anything not listed in this plan"; contacts loaded by the client, or the up-to-50 add-on.
- 2026-12-28: Sarah gave the go. Blank plan drafted (`0 - CCC\CRM\Build Plan`): one page, fillable, fill test passed. **Blank Build Plan approved by Sarah 2026-12-28.**
- 2026-12-28 rulings: access for the owner plus one; the app sits in the client's own free GitHub account; up to 50 contacts loaded together at the walkthrough and included in the $750 (replaces the $200 add-on on pilots).
- 2026-12-28 price rulings: standard builds are paid half at signing and half at the handoff walkthrough, with the first half refundable until setup starts (price still about $1,500 until the pilots are timed). Loading more than 50 contacts, or a list that needs cleaning up, is $200 flat for up to 200 contacts, cleanup included; bigger or messier lists are quoted. Test 200 contacts before offering it.
- 2026-12-28: pilots are Google only until CRM-003 is built. List cleanup is done in the client's own Google account, and CCC keeps no copy.
- Left before the first pilot: one paste in a real Google Sheet with the CRM closed, a 200-contact test before offering the $200 load, and GitHub Support's answer on hosting a client's private CRM on GitHub Pages.
- Paste test 2026-12-28 (simulated Sheet): 50 made-up contacts pasted with the CRM closed load clean. Pasted while the CRM is open, the next save in the CRM wipes them (N3). Close the CRM in every tab and device before pasting. One paste in a real Google Sheet still owed before the first pilot.

## Testing

### CRM-019 · Feature · M — Use a Sheet someone shared with me
As a business owner, I want a second person to work in the same CRM Data sheet, and to be able to take that access away.
- Found 2026-12-28 and confirmed live by Sarah with a second Google account: the CRM made that person a blank Sheet instead of opening the shared one. `drive.file` only covers files a person made with the app or picked in it.
- [x] Settings has **Use a Sheet someone shared with me**: Google's file picker, checks it's a CRM Sheet, remembers it on that device. Same narrow permission as before.
- [x] Access taken away: contacts clear off the screen on the next load or save, with a message. The CRM never makes a blank Sheet in its place.
- [x] View-only access is explained. **Use my own Sheet instead** goes back. Other tabs follow a switch, and pending rows only go to the Sheet they came from.
- [x] Setup guides cover adding and removing a person.
- Approved by Sarah 2026-12-28. Passes 45/45 (test 45, mocked Google). Needs the **Google Picker API** turned on in each Cloud project.
- Live check 1, 2026-12-28 (Sarah): signed in, then Google's picker showed "Can't access your Google Account" (third-party cookies blocked) with no way to close it. Fixed: a Close bar over the picker, and Escape works too. The cookie block itself is a browser setting; steps are in the setup guides.
- Live check 2, 2026-12-30 (Sarah): PASSED for adding a person. Second account picked the shared Sheet; all 37 contacts showed. 
- Live check 3, 2026-12-30 (Sarah): PASSED for taking access away. The contacts cleared and the "You don't have access" message showed. The Sheet had been open to anyone with the link, which kept the removed account in until General access was set to Restricted. Step added to both setup guides.
- Fixed 2026-12-30, found in that check with the CRM open in two windows: (1) the "Sample data" bar stayed over real contacts; (2) signing in from one window could make the other create a stray blank Sheet. Only a click on Connect can create one now. Settings no longer tells a second person the data is in their own account. Test 45 extended. Test 27 assumed the current month is always the largest, so it failed at month end; test corrected, app was right.
- Fixed 2026-12-30: a person locked out had no Disconnect button, so nobody could switch accounts on that device. Test 45 covers it.
- Still to check: the picker once on a phone.
- Known limits: follow-up events stay on the calendar of whoever saved them; two people saving at once can overwrite each other (CRM-006, N3).
- Hold "owner plus one", the $100 third-person add-on and the "employee leaves" copy until two people can save without overwriting each other, or Sarah rules otherwise.

### CRM-018 · Bug · S — Dropdown values not on the lists get erased
As Sarah, I want a lead source, contact type or industry that isn't on the CRM's lists to stay put when I save a contact.
- Cause: the dropdown couldn't show a value that wasn't on its list, so it showed blank, and saving anything on the contact wrote the blank back (D-08).
- [x] The contact's own value now shows in the dropdown and is kept until someone changes it.
- Push approved by Sarah 2026-12-28. Passes 44/44 (test 44). Values already erased before the fix don't come back on their own. Waiting on Sarah's check.

### CRM-005 · Feature · M — Package the Google template
As CCC, I want the Google template packaged so a business owner (or I, on a CRM Build) can set up their own copy without me rebuilding anything.
- Approved 2026-12-05. Google only; the Microsoft 365 template follows CRM-003.
- Option A: each buyer uses their own Google Cloud project (Testing mode, their own test users, their own Client ID). No CCC-run app and no Google verification.
- [x] Plain-English setup guide (`template/SETUP.md`): GitHub Pages, Cloud project, test users, Client ID in `config.js`, make it yours, troubleshooting.
- [ ] Screenshots in the guide: taken during the first real dry run (needs a real Google Cloud console).
- [x] Zip built from the same app files by `tools/build_template.py`: neutral config as `config.js`, no CCC logo or fonts, build stops on any CCC text. Leftover `tack-crm` storage key renamed to `crm`.
- [x] Install checklist (SETUP.md Part 5) plus test 42 (build, no CCC text, loads on its own at both widths). Passes 42/42.
- [x] Ships as plain "CRM" until a product name is picked.
- Not required to build, required before selling: CRM-006 security review (N14) and two-device editing (N3). CSV import (CRM-004) nice to have.
- Live check: follow SETUP.md start to finish on a fresh GitHub repo and Google account, time it, and take the screenshots.

### CRM-012 · UX · S — One-click next step + calendar
As Sarah, I want setting a next step and putting it on my calendar to be one click, from New contact and from the contact page.
- [x] New contact: "Add to Google Calendar" box next to Time, ticked by default when connected; Create contact saves and adds the event.
- [x] Contact page: "On my Google Calendar" box; Save next step adds or updates the event; unticking and saving takes it off the calendar (step kept). Separate calendar button removed when connected.
- [x] Demo / not connected: no box; the .ics button stays.
- Approved 2026-12-05. Passes 41/41 (test 41; tests 15 and 36 updated). Waiting on Sarah's live check.

### CRM-015 · Bug · S — Next step boxes refill after Done
As Sarah, when I click ✓ Done I want the Next step boxes to stay empty so I don't re-save an old step by accident.
- Cause: the browser's autofill refilled the boxes (blue shading in Sarah's screenshot); clicking Save or the calendar button then re-saved the old step.
- [x] Next step form and every contact-form box set to autocomplete="off".
- Passes 40/40 (test 40). Waiting on Sarah's check in Edge: Done, boxes stay empty.

### CRM-013 · UX · S — "Sample data" banner on the demo
As Sarah, I want an obvious "Sample data" banner on the demo CRM so prospects and screenshots never mistake it for real data.
- [x] Dark bar under the header with a "SAMPLE DATA" tag on every page whenever demo data is in use (`?demo` link or demo data source); gone on a Google-connected CRM.
- Approved 2026-12-05. Passes 39/39 (test 39). Waiting on Sarah's check.

### CRM-014 · Change · S — Neutral template name "CRM"
As Sarah, I want the neutral template to show plain "CRM", since the working name "Tack" is dropped.
- [x] `config.example.js` appName is "CRM"; test 3 updated.
- Approved 2026-12-05. Waiting on Sarah's check (`?demo&config=example`).

### CRM-011 · Feature · S — Bulk "mark done" on the Follow-ups page
As Sarah, I want to tick follow-ups on the Follow-ups page (or select all) and mark them done in one go, on my live CRM and in the demo.
- [x] Checkbox on each follow-up (Overdue, Due this week, Coming up), Select all, "N selected", ✓ Mark selected done, Clear.
- [x] Marks done, doesn't delete: each is logged "Done: …" on its contact, next step/date/time cleared, Google Calendar event removed; contacts stay.
- [x] One write per Sheet tab on the live CRM. Works the same in `?demo`.
- Approved 2026-12-05 ("bulk delete or mark all complete"). Passes 38/38 at both widths (test 38). Waiting on Sarah's check.

## Ready

### CRM-003 · Feature · L — Microsoft 365 version
As a business on Microsoft 365, I want the CRM to keep data in Excel in OneDrive and follow-ups in Outlook Calendar.
- Approved 2026-12-08. Plan drafted 2026-12-04 (SETUP-MS365.md, `ms365.js` adapter, its own mocked tests, own live check).
- **Blocked: needs a Microsoft 365 Business Basic tenant.** Sarah's personal Microsoft 365 plan has no SharePoint Online or Power Apps, and the developer plan can't be signed up for with a personal account. Business Basic is the cheapest plan with SharePoint plus the seeded Power Apps and Power Automate. Don't start until the tenant exists.
- Build on SharePoint Lists and standard connectors only. Power Automate on Business is cloud flows only.
- Before any client build: verify license behavior on a real tenant (one Business Basic user reported a license prompt on a SharePoint-only canvas app), and live-check the "syncs between phone and computer" and calendar claims on Microsoft 365. Both were only checked on Google (2026-12-04).
- Acceptance: same functions as Google mode; same tests pattern; live check passes on desktop and phone.
- Acceptance (Sarah, 2026-12-28): includes the Customers by lead source table on the Forecast page (CRM-017), because the CRM Build page lists it.



### CRM-004 · Feature · M — CSV import
As a template buyer switching CRMs, I want to import my contacts from a CSV so I don't retype them.

### CRM-006 · Risk · M — Open risks (QA workbook, Not Covered tab)
Two devices editing at once (N3), session expiry (N4), real-phone card drag (N6), other browsers (N7), accessibility (N8), large data (N9), offline (N10), time zones/DST (N13), security review (N14).

## Done

- 2026-12-28 · CRM-017 · Customers by lead source on the Forecast page: contacts, customers and won money per source, "Not set" row, total; demo data to match (80ec6dc, 8134d32, test 43). Sarah's live check passed 2026-12-28.
- 2026-12-05 · CRM-009b · Bulk delete on the Google-connected CRM (390a749, test 37). Sarah's live check passed.
- 2026-12-05 · CRM-008 · Optional follow-up time; nextTime column at the end of Contacts (7a439ab, test 36). Sarah's live check passed: event landed on Google Calendar.
- 2026-12-05 · CRM-009 · Tick-and-delete on the Contacts page, demo data (837aa1c, test 35). Sarah's check passed.
- 2026-12-05 · CRM-010 · ?demo link with fictional sample data, tab-only, no Google (67ce4c3, test 34). Sarah used it for the demo delete check.
- 2026-12-05 · CRM-002 (D-04) · One Google sign-in covers every tab; tabs follow Disconnect, reconnect and expiry (2a8e91f, test 33). Sarah's live check passed 2026-12-05: Open in CRM from a calendar event opened the contact already connected.
- 2026-12-05 · CRM-001 (D-03) · Done, clearing the next step, or deleting a contact removes the Google Calendar event (8b0b9e2, test 32). Sarah's real-Calendar check passed 2026-12-05.
- 2026-12-04 · D-06 · Sheet rows with blank or repeated ids get a unique id on load (test 31).
- 2026-12-04 · D-05 · SETUP-GOOGLE.md: no-organization path, troubleshooting.
- 2026-12-04 · Google live check: sign-in, phone/desktop sync and Calendar passed (closes N1, N2, N5).
