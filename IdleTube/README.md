# Idle Tube

A video site in plain HTML, CSS and JavaScript, with no build step. It is also in the IDLE OS App Store (`STORE_APPS` in the site's `index.html`).

## Accounts
Idle Tube uses the site account, the same one as IDLE OS and Bird Quest X (`BirdQuestX/accounts/firebase.js`). Guests can use everything; signing in gives each person their own library and syncs it between devices.

Syncing needs the `idleTube` rule from `BirdQuestX/accounts/firebase-database.rules.json` to be published in the Firebase console. See "Publishing the rules" in the Bird Quest X README. Until then, libraries stay in each browser.

## Videos
Signed-in people can share videos with everyone. Files go to a free Supabase project and the list goes in the Firebase database (`js/cloud.js`). Limits: 50 MB per video, 5 videos per account. If sharing is unavailable, a video can be kept on the device instead.

Signed-in people can comment on shared videos (up to 20 comments each per video, 500 characters each). Comments are public. The person who wrote a comment, the video's uploader and staff can delete it.

Anyone signed in can report a video or a comment. The Owner and CoOwners see them under Account > Reports and can remove any video or comment.

Setup:
1. Create a free Supabase project.
2. Supabase > Authentication > Third-Party Auth: add Firebase with project ID `bird-quest-x`.
3. Supabase > SQL Editor: run `supabase-setup.private.sql`.
4. Put the Project URL and publishable key in `js/config.js`.
5. Firebase > Realtime Database > Rules: publish `BirdQuestX/accounts/firebase-database.rules.private.json`.

The files without "private" in the name are public copies with placeholder emails. Git ignores the private ones. When one changes, change both.

The free plan has 1 GB of storage and 5 GB of downloads, and pauses a project after a week without activity.

Videos can also be added by hand in `videos.js`.
