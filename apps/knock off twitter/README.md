# Idle Chatter

A small microblogging app: notes, pictures, GIFs, replies, follows and friends.
It is a static site, so it runs on GitHub Pages with no server or build step.

## Accounts and shared notes

Idle Chatter uses the site account, the same one as IDLE OS, Bird Quest X and Idle Tube.
People can sign in, sign up, use Google or reset their password from the app. Signing in or
out here does it for the whole site. There is no separate profile to make: the first visit copies the
account's name, @username and picture, and they can be changed here with Edit profile.

Notes, likes, echoes, follows, friends and pictures are shared through the site's Supabase
project (the same one as Idle Tube). Anyone can read notes; only signed-in people with a
profile can post, and people can only change or delete their own things. Saved notes are
private. Friends can send each other private messages: only the two people can read them in the app, and
unfriending stops new ones. (They aren't end-to-end encrypted, so whoever runs the Supabase project
could see them in its dashboard.) Notifications are worked out from the data, so there is nothing extra to store.

The Owner and CoOwners (the same accounts as IDLE OS and Idle Tube, with a verified email)
see a delete button on every note and can remove anyone's note and its pictures.

Cuss words are blocked in notes, picture descriptions and messages, both in the page and on the server.
To change the words, edit `filter.js`, run `npm run filter`, then run `supabase-setup.sql` again.

Setup (once, and again whenever `supabase-setup.sql` changes):
1. Supabase > Authentication > Third-Party Auth must have Firebase with project ID `bird-quest-x`
   (already done for Idle Tube).
2. Supabase > SQL Editor: paste all of `supabase-setup.sql` and press Run. It is safe to run again.

The project URL and publishable key are in `cloud.js`. Until the tables exist, the app says so
and saves everything in the visitor's own browser (IndexedDB). If Supabase can't be reached, it shows an
error with a Try again button instead.

## Run it locally

`python -m http.server 4321`, then open http://localhost:4321. Opening `index.html` directly won't work.
`npm test` runs the data tests (needs Node).

| File | What it does |
| --- | --- |
| `app.js` | The interface |
| `store.js` | Data and rules; sends changes to Supabase, or saves to IndexedDB |
| `cloud.js` | Site sign-in and the Supabase connection |
| `filter.js` | The cuss word filter |
| `supabase-setup.sql` | Tables, rules and picture storage for Supabase |
| `index.html`, `style.css`, `icon.svg` | Page, styling and logo |
