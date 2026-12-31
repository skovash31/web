# Monkey Canopy

A multiplayer VR game for the browser. You move with your arms, using a JavaScript port of
[GorillaLocomotion](https://github.com/Another-Axiom/GorillaLocomotion). It is all static files: no server and no build step.

## Put it on GitHub Pages

1. Upload everything in this folder to a GitHub repository.
2. In the repository, open **Settings > Pages**, choose **Deploy from a branch**, then `main` and `/ (root)`.
3. Open the address it gives you in your headset's browser and press **Enter VR**.

To run it on your computer, serve the folder (`npx http-server`) and open the `localhost` address. Opening `index.html`
directly does not work, because browsers block modules on `file://`.

## Rooms

- Every mode has its own lobbies: casual starts in `MAIN1`, tag in `TAG1`, Be the Monster in `MONSTER1`. When one has 10
  players, the next player goes to `MAIN2`, `TAG2` or `MONSTER2`, and so on.
- Pick the mode on the start page, or with MODE on the computer in the start room.
- On the computer, type any code and press ENTER to create or join a private room. A full private room refuses.
  It keeps the mode of whoever created it.
- Add `?room=CODE` to the address to share a link straight into a room.

## Tag

With 2-3 players one is it and passes it on by touch. With 4 or more it is infection: everyone tagged joins in, and a new
round starts when nobody is left. Whoever is it glows orange and moves slightly faster. The rules are in `game/TagRules.js`.

## Be the Monster

Needs 2 players. One is the monster and gets two minutes to catch everyone; the others get a 6 second head start. To cheese
pull someone, squeeze both grips on them and pull your hands apart. Letting go early drops them. On a flat screen, click
someone nearby. Caught players are ghosts until the next round. Every 45 seconds a ping shows everyone's name through the
walls. The rules are in `game/HuntRules.js`, the effects in `game/Gore.js`.

Blood can be switched off per player, on the start page or with G on the computer's MODE page. It then becomes fluff.

## Voice chat

Voices come from where each player is and fade with distance. The microphone is off until you turn it on, on the start page
or with VOICE on the computer. Allow it once on the start page before entering VR. VOICE can also mute single players.
Browsers only allow microphones on `https://` (GitHub Pages is) or `localhost`.

## How players connect

Players connect directly to each other. The free [PeerJS](https://peerjs.com) cloud service introduces them, and the first
player in a room relays for the rest. If they leave, another player takes over. Some strict networks block direct
connections. To use your own PeerJS server, pass its options as `broker` where `game/main.js` creates `Net`.

## What is where

| Folder | Contents |
| --- | --- |
| `gorilla-locomotion/` | The ported movement and its physics. Works on its own; also packed as `gorilla-locomotion-js.zip`. |
| `engine/` | The engine: frame loop, WebXR, input, sound, rooms, voice. Runs any object with `load`, `start`, `update`, `stop`. |
| `game/` | Map, avatars, computer, game modes, main loop. |
| `assets/` | `Monkey.glb` (finger rig) and the map's baked light. |
| `extras/forest-map/` | The earlier forest map. Not used by the game. |
| `lib/` | three.js and PeerJS, both MIT. |
| `tools/` | `bake-map.js`: run `node tools/bake-map.js` after changing the map. `rig-monkey.js`: how the FBX became the GLB. |

Tests: `npm test`, and `tests/net-test.html` in a browser for rooms.
