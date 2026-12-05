# Connect the CRM to Google Workspace (one-time, about 15 minutes)

Your data goes in a Google Sheet in **your** Drive, and follow-ups go on **your** Google Calendar. The app runs in your browser, with no server in between. Sign in with the Google account that should own the data. For Cornett Consulting Company, that's the CCC Workspace email.

## 1. Create a Google Cloud project
1. Go to https://console.cloud.google.com/ while signed in with your CCC Workspace account.
   - Ignore the "Try for free" / free-credits banner. The CRM doesn't need billing; just leave it.
2. Use the project picker (top left) and choose **New project**. Name it `CRM`.
3. **Parent resource / Organization:** pick your organization if one is listed. If it only shows **No organization**, that's fine; keep it and use step 3B below.
4. Click **Create**, then select the project so its name shows in the top bar.

## 2. Turn on the three APIs
1. Open **APIs & Services → Library**.
2. Search for and **Enable** each of these: **Google Sheets API**, **Google Drive API**, **Google Calendar API**.

## 3. Set up the consent screen
Open **Google Auth Platform** (older screens call it **APIs & Services → OAuth consent screen**) and click **Get started**. Then follow 3A or 3B.

### 3A. Your project has an organization: Internal
1. App name: `CCC Pipeline`. Support email: your CCC email.
2. Audience: **Internal**. Only people in your organization can sign in, and you skip Google's app review.
3. Contact info: your CCC email. Agree to the policy and click **Create**.

### 3B. "No organization": External, Testing
Use this when Internal isn't offered (the project shows **No organization**).
1. App name: `CCC Pipeline`. Support email: your CCC email.
2. Audience: **External**.
3. Contact info: your CCC email. Agree to the policy and click **Create**.
4. Go to **Audience → Test users → Add users**, add the email you'll sign in with, and save. Only test users can sign in.
5. Leave **Publishing status** on **Testing**. Don't publish.
6. When you sign in (step 5), Google shows *"Google hasn't verified this app."* That's expected for your own app: click **Continue**.

## 4. Create the sign-in key (OAuth Client ID)
1. Open **APIs & Services → Credentials → Create credentials → OAuth client ID** (or **Google Auth Platform → Clients → Create client**).
2. Application type: **Web application**. Name: `CRM web`.
3. Under **Authorized JavaScript origins**, click **Add URI** once for each, and add **both**:
   - `https://3ccconsulting.com`
   - `https://3ccconsulting.github.io`

   Type them exactly: `https`, no trailing `/`, no `/crm`. Missing the first one causes **Error 400: origin_mismatch** at sign-in.
4. Leave "Authorized redirect URIs" empty. Click **Create**. (Changes to origins can take from 5 minutes to a few hours to take effect.)
5. Copy the **Client ID**. It ends in `.apps.googleusercontent.com`.

## 5. Connect the app
1. Open the CRM, go to **Settings → Where your data lives**, and choose **My Google Workspace**.
2. Paste the Client ID and tap **Connect Google**. In Google's account chooser, pick the account that should own the data (the CCC email). If that account isn't listed, add it first: go to https://accounts.google.com, click your profile picture → **Add another account**. Approve the two permissions:
   - *See, edit, create and delete only the specific Google Drive files you use with this app*: the CRM can only touch the sheet it creates, not the rest of your Drive.
   - *View and edit events on all your calendars*: used only to add follow-up events.
3. First time: the app creates a sheet named **CCC CRM Data** and asks whether to start empty or copy the demo data. Choose **Start empty** for real use.
4. Do the same on your phone, using the same Client ID and the same account. Both devices read and write the same sheet.

## Good to know
- **Sessions last about an hour.** After that, the app shows a **Reconnect** button. One tap and you're back. Nothing is lost while the app is open; unsaved changes are flagged.
- **Backups:** the sheet *is* your database. Open it any time from Settings → *Open my Google Sheet*. Google keeps version history (File → Version history).
- **Don't rename the sheet's tabs or header row.** Adding rows by hand in the sheet works; reload the app to see them. If you leave the id (column A) blank, the app fills one in when it loads.
- **One click to the calendar:** when you're connected, New contact has an *Add to Google Calendar* box (ticked by default) and the contact page has *On my Google Calendar*. Saving puts the follow-up on your calendar or updates it; untick and save to take it off.
- **Follow-up times** are saved in a `nextTime` column at the end of the Contacts tab (added automatically). Blank means 9:00 AM.
- **Reload the app after editing the sheet, before you change anything in the app.** Each save from the app rewrites that whole tab, so an app that's still showing old data can overwrite your sheet edits.
- **Follow-up times use your device's time zone** (9:00 AM local). If an event shows at the wrong hour in Google Calendar, check Calendar → **Settings → General → Time zone**; a calendar set to UTC shows a 9:00 AM Eastern event at 2:00 PM.
- **One sign-in covers every tab** in the same browser (for example, the *Open in CRM* link in a calendar event opens already connected). **Disconnect** signs out every tab.
- **Paste the Client ID into `config.js`** (`google.clientId`) if you'd rather not paste it on each device.

## Troubleshooting
| What you see | What it means | Fix |
|---|---|---|
| **Error 400: origin_mismatch** | The site address isn't in Authorized JavaScript origins. | Step 4: add both origins exactly, save, wait about 10 minutes. |
| **Error 403: access_denied** | The account isn't a test user (3B), or isn't in your organization (3A). | Add the email under Audience → Test users, or sign in with the right account. |
| *"Google hasn't verified this app"* | Normal for an External app in Testing. | Click **Continue**. |
| Signed in with the wrong account | The browser picked your default Google account. | Disconnect in Settings, add the right account (step 5), connect again and pick it. |
| Old behavior after an update | Your browser is using cached files. | Press **Ctrl + Shift + R** (on a phone, close and reopen the tab). |
