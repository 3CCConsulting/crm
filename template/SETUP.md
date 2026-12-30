# Set up your CRM

This gets your own CRM online, connected to your own Google account. Your contacts go in a Google Sheet in your Drive and your follow-ups go on your Google Calendar. The app runs in your browser. Nobody else runs a server or a database in the middle, and nobody else holds a copy of your data.

Do it in one sitting, on a computer, signed in to the Google account that should own the data. You don't need to write any code, and it doesn't cost anything.

What you'll end up with:
- Your CRM at an address like `https://yourname.github.io/crm/`
- A Google Sheet called **CRM Data** in your Drive (that's your database)
- Follow-ups on your Google Calendar

Keep a notepad open. You'll copy two things along the way: your **site address** (Part 1) and your **Client ID** (Part 2).

---

## Part 1. Put the app online (GitHub Pages)

1. Unzip the CRM folder you were given. You'll upload the files inside it, not the folder itself.
2. Go to https://github.com and create a free account (or sign in). Your username becomes part of your address, so pick one you're happy with.
3. Click **+** (top right) → **New repository**.
   - Repository name: `crm`
   - Choose **Public**. Only the app's code goes here. Your contacts never do; they stay in your Google Sheet.
   - Tick **Add a README file**, then click **Create repository**.
4. In the new repository, click **Add file → Upload files**. Drag in every file from the unzipped folder, then click **Commit changes**.
5. Go to **Settings → Pages**. Under **Build and deployment**, set **Source** to **Deploy from a branch**, pick **main** and **/ (root)**, and click **Save**.
6. Wait a minute or two, then refresh that page. It shows your site address, something like `https://yourname.github.io/crm/`. Write it down.
7. Open the address. You should see the CRM. Add `?demo` to the end of the address to look around with made-up sample data.

**Your origin.** For Part 2 you need the start of your address only: `https://yourname.github.io`. That's `https://`, your username, `.github.io`, and nothing after it. No `/crm`, no trailing `/`.

---

## Part 2. Connect Google (one time)

### 2a. Create a Google Cloud project
1. Go to https://console.cloud.google.com/ signed in with the Google account that should own the data.
   - Ignore any free-trial or billing banner. The CRM doesn't need billing.
2. Use the project picker (top left) and choose **New project**. Name it `CRM`.
3. **Organization:** if your business uses Google Workspace and your organization is listed, pick it. If you only see **No organization**, that's fine.
4. Click **Create**, then select the project so its name shows in the top bar.

### 2b. Turn on four APIs
1. Open **APIs & Services → Library**.
2. Search for and **Enable** each one: **Google Sheets API**, **Google Drive API**, **Google Calendar API**, **Google Picker API**. (Picker is what lets a second person open a sheet you share with them.)

### 2c. Set up the sign-in screen
Open **Google Auth Platform** (older screens call it **APIs & Services → OAuth consent screen**) and click **Get started**.

1. App name: `CRM` (or your business name). Support email: your email.
2. Audience:
   - **Internal** if it's offered (your project belongs to a Google Workspace organization). Only people in your organization can sign in.
   - **External** if Internal isn't offered. Then do steps 4 to 6 below.
3. Contact info: your email. Agree to the policy and click **Create**.
4. (External only) Go to **Audience → Test users → Add users**. Add the email you'll sign in with, plus anyone else who'll use the CRM. Save. Only people on this list can sign in.
5. (External only) Leave **Publishing status** on **Testing**. Don't publish.
6. (External only) When you sign in, Google shows *"Google hasn't verified this app."* That's expected for your own app. Click **Continue**.

### 2d. Create your Client ID
1. Open **Google Auth Platform → Clients → Create client** (or **APIs & Services → Credentials → Create credentials → OAuth client ID**).
2. Application type: **Web application**. Name: `CRM web`.
3. Under **Authorized JavaScript origins**, click **Add URI** and paste your origin from Part 1, for example `https://yourname.github.io`. If you also use your own domain for the CRM, add that origin too, for example `https://www.yourbusiness.com`.
4. Leave **Authorized redirect URIs** empty. Click **Create**.
5. Copy the **Client ID**. It ends in `.apps.googleusercontent.com`.

New origins can take from 5 minutes to a few hours to start working. If you get **origin_mismatch** in Part 3, give it a little longer.

---

## Part 3. Put your Client ID in the app and connect

1. Back in your GitHub repository, open `config.js` and click the pencil (**Edit this file**).
2. Find `clientId: ""` near the bottom and paste your Client ID between the quotes:
   `google: { clientId: "1234-abcd.apps.googleusercontent.com", sheetName: "CRM Data" }`
3. Click **Commit changes**. Wait a minute for the site to update.
4. Open your CRM and go to **Settings → Where your data lives**. Choose **My Google Workspace** and click **Connect Google**.
5. Pick the account that should own the data and approve the two permissions:
   - *See, edit, create and delete only the specific Google Drive files you use with this app.* The CRM can only touch the sheet it creates or one you pick, not the rest of your Drive.
   - *View and edit events on all your calendars.* Used only to add, move and remove your follow-up events.
6. The first time, the app creates a sheet named **CRM Data** and asks whether to start empty or copy the sample data. Choose **Start empty**.
7. On your phone, open the same address, go to Settings, choose **My Google Workspace** and connect with the same account. Both devices use the same sheet.

---

## Part 4. Make it yours (optional)

Everything lives in `config.js`. Edit it on GitHub with the pencil, commit, and reload the CRM.

| Setting | What it changes |
|---|---|
| `appName` | The name in the top bar |
| `businessName` | Your business name |
| `logo` | Upload your logo file to the repository, then put its file name here, e.g. `"logo.png"` |
| `theme` | Colors. `accent` and `cta` are the main ones |
| `stages` | Your pipeline columns and the odds for each one (`prob`, 0 to 100). Keep one `won` and one `lost` stage |
| `contactTypes`, `leadSources`, `industries`, `lostReasons` | The dropdown lists |
| `calendar` | Default follow-up time, event length and reminder |

Keep the quotes and commas as they are. If the CRM shows a blank page after an edit, a comma or quote is usually missing. Click the file's **History** on GitHub to see or undo the change.

Change the stages and lists before you start entering real contacts.

---

## Part 5. Check it works

Do these once, on your real account. Tick each one off.

- [ ] The CRM opens at your address on your computer.
- [ ] **Settings** shows you connected to Google, with your email.
- [ ] **Settings → Open my Google Sheet** opens a sheet called **CRM Data** in your Drive.
- [ ] Add a test contact with a next step, a date and a time, with **Add to Google Calendar** ticked. The event shows up on your Google Calendar at that time.
- [ ] Open the CRM on your phone, connected to the same account. The test contact is there.
- [ ] Change the test contact on your phone, then reload on your computer. The change is there.
- [ ] Click **✓ Done** on the test contact. The calendar event goes away.
- [ ] **Export CSV** downloads a file that opens in Excel or Google Sheets.
- [ ] Delete the test contact. It's gone from the sheet too.

If every box is ticked, you're set up.

---

## Give another person access

Each person uses their own Google account. They never need your password.

1. **Share the sheet.** Open **CRM Data** from Settings, click **Share**, add their email as **Editor** and click **Send**.
2. **Lock the link and turn off resharing.** In the same Share window, set **General access** to **Restricted**. If it says *Anyone with the link*, anyone who has the link can open your contacts, and removing a person won't lock them out. Then click the gear and untick **Editors can change permissions and share**. Otherwise they can let other people in.
3. **Let them sign in** (External only). Google Cloud → **Google Auth Platform → Audience → Test users → Add users**, add their email and save.
4. **They connect.** On their device they open the CRM, go to **Settings**, choose **My Google Workspace** and click **Use a Sheet someone shared with me** (not Connect Google). They sign in, pick **CRM Data** and click **Select**. They do this once on each device.

**If Google's picker shows a cookie or sign-in message:** the browser is blocking Google's cookies inside the CRM page. Click **Close** at the bottom, then:
1. Use a normal window, not a private one.
2. In the same browser, open `drive.google.com` and sign in with that person's account.
3. In Edge: **Settings → Privacy, search, and services → Cookies**, turn **Block third-party cookies** off. Other browsers have a similar setting.
4. Reload the CRM and try again. Once the sheet is picked, the setting can go back on.

What to know:
- **One person saves at a time.** Two people changing things at the same moment can overwrite each other.
- **Follow-up events go on the calendar of whoever saves them.** They don't move to the next person's calendar. The next step itself stays on the contact for everyone.

### Take someone's access away
1. Open the sheet, click **Share**, click the arrow next to their name, choose **Remove access** and save. Check that **General access** says **Restricted**.
2. (External only) Take their email off **Test users**.

The CRM stops loading and saving for them. A CRM page they already have open can keep showing contacts until it reloads or they try to save. Anything they exported or copied before that stays with them.

---

## Good to know

- **Your sheet is your database.** Open it any time from Settings. Google keeps its version history (File → Version history).
- **Don't rename the sheet's tabs or its header row.** You can add rows by hand in the sheet; reload the CRM to see them.
- **Reload the CRM after editing the sheet, before you change anything in the CRM.** Each save rewrites that whole tab, so an out-of-date screen can overwrite your sheet edits.
- **Sessions last about an hour.** Then the CRM shows **Reconnect**. One click and you're back.
- **One sign-in covers every tab** in the same browser. **Disconnect** signs out every tab.
- **Follow-up times use your device's time zone.** If an event lands at the wrong hour, check Google Calendar → Settings → General → Time zone.
- **Adding or removing a person:** see *Give another person access* above.
- **The sample data** on `?demo` is made up and lives only in that browser tab. It never touches your sheet.

## Troubleshooting

| What you see | What it means | Fix |
|---|---|---|
| **Error 400: origin_mismatch** | Your site address isn't in Authorized JavaScript origins. | Part 2d: add your origin exactly (`https://`, no `/crm`, no trailing `/`), save, wait about 10 minutes. |
| **Error 403: access_denied** | The account isn't a test user (External), or isn't in your organization (Internal). | Add the email under Audience → Test users, or sign in with the right account. |
| *"Google hasn't verified this app"* | Normal for your own External app in Testing. | Click **Continue**. |
| "Add your Google OAuth Client ID in Settings first" | `config.js` has no Client ID yet, or the site hasn't updated. | Part 3, then wait a minute and reload. |
| Signed in with the wrong account | The browser picked your default Google account. | Disconnect in Settings, then connect again and pick the right account. |
| A second person sees an empty CRM | They clicked **Connect Google**, which opened a new sheet of their own. | Settings → **Use a Sheet someone shared with me**, then pick your sheet. |
| The file picker is blank or shows an error | The Google Picker API is off, or the browser blocks third-party cookies (private windows often do). | Part 2b: enable it, wait a few minutes. For cookies, see *Give another person access*. |
| Old behavior after an update | Your browser is using cached files. | Press **Ctrl + Shift + R** (on a phone, close and reopen the tab). |
| Blank page after editing `config.js` | A typo in the file, usually a missing comma or quote. | Undo the last change from the file's History on GitHub. |
