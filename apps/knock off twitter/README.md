# Idle Chatter

A small microblogging app: notes, pictures, GIFs, replies, follows and friends.
It is a static site, so it runs on GitHub Pages with no server or build step.

## Publish on GitHub Pages

1. Create a repository on GitHub and push this folder to its `main` branch.
2. In the repository, open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, then `main` and `/ (root)`.

## Where the data lives

Everything is saved in the visitor's own browser (IndexedDB). Visitors can't see each
other's notes, and clearing site data erases them. Profiles have no passwords, because
they only separate people sharing one browser. Sharing between people needs a hosted
backend; every read and write goes through `api()` in `store.js`, so that is the place to connect one.

## Run it locally

`python -m http.server 4321`, then open http://localhost:4321. Opening `index.html` directly won't work.
`npm test` runs the data tests (needs Node).

| File | What it does |
| --- | --- |
| `app.js` | The interface |
| `store.js` | Data and rules, saved to IndexedDB |
| `samples.js` | Sample people and notes added on first visit |
| `index.html`, `style.css`, `icon.svg` | Page, styling and logo |
