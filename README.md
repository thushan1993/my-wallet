# MY WALLET (iPhone app, free)

MY WALLET is a web app that you install on your iPhone from Safari. It needs no App Store and costs nothing.
It works without internet, and your data is saved on the phone.

## Files
- `index.html`, `app.js`: the app
- `sw.js`: lets the app work offline
- `manifest.webmanifest`, `icons/`: app name and icon on your home screen
- `apps-script.gs`: optional Google Sheet sync

## Put it online (free, one time)
The app must be on an https address before Safari can install it. The easiest way is GitHub Pages:
1. Make a free account at github.com.
2. Create a new **public** repository called `my-wallet`.
3. Connect GitHub to Claude at https://claude.ai/connect-github. Claude then uploads these files and turns on Pages.
4. Your app address will be `https://<your-username>.github.io/my-wallet/`.

(You can also use Netlify Drop from a computer: go to https://app.netlify.com/drop and drag this folder onto the page.)

## Install on iPhone
1. Open the app address in **Safari**.
2. Tap **Share** (the square with an arrow), then **Add to Home Screen**, then **Add**.
3. Open MY WALLET from your home screen.

## Google Sheet sync (optional, needs a computer once)
1. Open your Google Sheet "Money Book - entries".
2. Go to **Extensions > Apps Script**. Delete what is there, and paste in all of `apps-script.gs`.
3. Change `change-this-word` to your own secret word, then save.
4. Click **Deploy > New deployment**. Pick type **Web app**. Set Execute as **Me** and Who has access **Anyone**. Click **Deploy** and allow access.
5. Copy the **Web app URL**.
6. In MY WALLET on your phone, go to **Settings > Google Sheet sync**. Paste the URL and your secret word, then tap **Save and sync now**.

After this, every entry you add on the phone goes into the sheet, and any rows you add in the sheet show up on the phone.
Anyone who has both the link and the secret word can read your sheet, so keep them private.

## Backup
Go to Settings > **Save backup file** and save it to iCloud Drive now and then. If you change phones, use **Restore from file**.
