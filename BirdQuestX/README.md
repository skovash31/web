# BirdQuestX
Bird Quest X A GAME WHERE BIRDS FIGHT TO THE DEATH inspired by super smash bros

## Sound and stats (Game/juice.js)

Sound effects made with Web Audio (no sound files) and the match stats on the result screen (eggs thrown, hits, damage). It only watches the game, so online matches and the anti-cheat aren't affected. Players can mute the sound with the N key or the Sound button in the game's top bar; it's remembered.

## Accounts

Bird Quest X uses the site account (the Account window on the IDLE OS desktop at the site's index.html). Signing in or out there signs you in or out of Bird Quest X too. `login.html` and `signup.html` just send people to it. Guests can still play other guests from the title menu ("or play as a guest").

## Friend system setup

Player IDs are Firebase Authentication UIDs. Enable **Email/Password** and **Google** sign-in in Firebase Authentication, create a **Realtime Database**, and publish the rules from [`accounts/firebase-database.rules.json`](./accounts/firebase-database.rules.json) in the Firebase Realtime Database Rules console. The database URL is configured in [`accounts/firebase.js`](./accounts/firebase.js); if you create the database in a different region, replace it with the exact URL shown in the Firebase console.

After signing in, the game lobby shows a player's ID. Players can share that ID, send friend requests, accept requests, and view/remove accepted friends. Friend requests and friend lists sync through Realtime Database across accounts and devices.

Game names also determine a unique lowercase `@name` (spaces and punctuation become underscores). @Names are reserved in Realtime Database and can be changed at any time, as long as the new @name is available. Existing accounts are assigned/reserved when they next open the game; if two existing names map to the same @name, the later account must choose another. Publish the rules in `accounts/firebase-database.rules.json` in the Firebase Realtime Database Rules console; otherwise @name reservation fails with a permission error. Username uniqueness is enforced by the database rules.

### Publishing the rules

The rules file in this repo is public, so it has placeholders (`OWNER_EMAIL`, `COOWNER_EMAIL_1`, `COOWNER_EMAIL_2`) instead of real emails. Swap in the real emails in the Firebase console before publishing, or publish `accounts/firebase-database.rules.private.json`, a copy with the real emails that Git ignores. Publishing the placeholders as they are locks every admin out. When you change the rules, change both files.

## Public FFA

"Play Public FFA" in the lobby drops any signed-in player into a public Free For All room, no host needed. The first player in a room runs it in their browser; rounds start by themselves every few seconds once 2+ birds are in, a bot joins if you're alone, and if the player running the room leaves, everyone moves to a new one automatically. Private FFA rooms with codes are still hosted by the Owner and CoOwner.

## Admin button

The Owner and CoOwners get an "Admin" button on the left side of the game (the same as pressing `\`), so the admin panel also works on phones and tablets.
