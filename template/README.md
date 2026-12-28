# CRM

A simple pipeline CRM that runs in your browser and keeps your data in your own Google account.

- Drag-and-drop pipeline: Lead, Discovery Call, Proposal Sent, Won or Lost
- A page for every contact, with notes and a next step
- Follow-ups on your Google Calendar
- A forecast weighted by each deal's odds
- Customers and won money by lead source
- Lead source and industry on every contact
- Syncs between phone and computer through your Google Sheet
- CSV export

There's no server and no database other than your own Google Sheet.

**To set it up, follow [SETUP.md](SETUP.md).**

## Files

| File | What it is |
|---|---|
| `index.html` | The page that loads the app |
| `config.js` | Your settings: name, colors, pipeline stages, lists, Google Client ID |
| `app.js` | The app |
| `google.js` | The Google Sheets and Calendar connection |
| `sample-data.js` | Made-up data for the `?demo` view |
| `styles.css` | Layout and styling |
| `SETUP.md` | Step-by-step setup |

Add `?demo` to your address to try it with made-up sample data.
