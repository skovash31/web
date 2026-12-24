# Idle Tube

A video site in plain HTML, CSS and JavaScript, with no build step. It is also in the IDLE OS App Store (`STORE_APPS` in the site's `index.html`).

## Accounts
Idle Tube uses the site account, the same one as IDLE OS and Bird Quest X (`BirdQuestX/accounts/firebase.js`). Guests can use everything; signing in gives each person their own library and syncs it between devices.

Syncing needs the `idleTube` rule from `BirdQuestX/accounts/firebase-database.rules.json` to be published in the Firebase console. See "Publishing the rules" in the Bird Quest X README. Until then, libraries stay in each browser.

## Videos
Uploads stay in the browser they were added from. To show a video to everyone, put the file in `videos/` (under 100 MB), add an entry to `videos.js`, and push. The Publish button on an upload writes the entry for you.
