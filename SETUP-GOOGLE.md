# Connect the CRM to Google Workspace (one-time, about 15 minutes)

Your data goes in a Google Sheet in **your** Drive, and follow-ups go on **your** Google Calendar. The app runs in your browser, with no server in between. Sign in with the Google account that should own the data. For Cornett Consulting Company, that's the CCC Workspace email.

## 1. Create a Google Cloud project
1. Go to https://console.cloud.google.com/ while signed in with your CCC Workspace account.
2. Use the project picker (top left) and choose **New project**. Name it `CRM` and click **Create**, then select it.

## 2. Turn on the three APIs
1. Open **APIs & Services → Library**.
2. Search for and **Enable** each of these: **Google Sheets API**, **Google Drive API**, **Google Calendar API**.

## 3. Set up the consent screen
1. Open **APIs & Services → OAuth consent screen** (it may be labeled **Google Auth Platform → Branding**).
2. App name: `CCC Pipeline`. Support email: your CCC email.
3. Audience / user type: **Internal**. This option only exists for Workspace accounts. It means only people in your organization can sign in, and you skip Google's app review.
4. Save.

## 4. Create the sign-in key (OAuth Client ID)
1. Open **APIs & Services → Credentials → Create credentials → OAuth client ID** (or **Google Auth Platform → Clients → Create client**).
2. Application type: **Web application**. Name: `CRM web`.
3. Under **Authorized JavaScript origins**, add both:
   - `https://3ccconsulting.com`
   - `https://3ccconsulting.github.io`
4. Leave "Authorized redirect URIs" empty. Click **Create**.
5. Copy the **Client ID**. It ends in `.apps.googleusercontent.com`.

## 5. Connect the app
1. Open the CRM, go to **Settings → Where your data lives**, and choose **My Google Workspace**.
2. Paste the Client ID and tap **Connect Google**. Approve the two permissions:
   - *See, edit, create and delete only the specific Google Drive files you use with this app*: the CRM can only touch the sheet it creates, not the rest of your Drive.
   - *View and edit events on all your calendars*: used only to add follow-up events.
3. First time: the app creates a sheet named **CCC CRM Data** and asks whether to start empty or copy the demo data. Choose **Start empty** for real use.
4. Do the same on your phone, using the same Client ID and the same account. Both devices read and write the same sheet.

## Good to know
- **Sessions last about an hour.** After that, the app shows a **Reconnect** button. One tap and you're back. Nothing is lost while the app is open; unsaved changes are flagged.
- **Backups:** the sheet *is* your database. Open it any time from Settings → *Open my Google Sheet*. Google keeps version history (File → Version history).
- **Don't rename the sheet's tabs or header row.** Adding rows by hand in the sheet works; reload the app to see them.
- **Paste the Client ID into `config.js`** (`google.clientId`) if you'd rather not paste it on each device.
