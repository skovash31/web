'use strict';

import {
    get,
    onDisconnect,
    onValue,
    off,
    auth,
    database,
    onAuthStateChanged,
    ref,
    remove,
    runTransaction,
    serverTimestamp,
    set,
    signOut,
    update,
    updateProfile
} from "../accounts/firebase.js?v=5";
import * as juice from './juice.js?v=2';

/* =====================================================================
   Config
   ===================================================================== */

const CANVAS_WIDTH = 800;
const CANVAS_HEIGHT = 600;
const PLAYER_SIZE = 50;
const MOVE_SPEED = 5;

// Physics
const GRAVITY = 0.6;
const JUMP_FORCE = 13;
const MAX_FALL_SPEED = 15;
const GROUND_TOP_CROP = 79; // ground.png is 100x100 and the grass starts 79px down (top is transparent)

// Level: everything here is drawn with ground.png and can be stood on.
// The floor spans the whole width; floating ones can be jumped up through
// from below and dropped through by holding S.
const PLATFORMS = [
    { x: 0,   y: 540, w: 800, h: 60, floor: true },
    { x: 90,  y: 410, w: 200, h: 24 },
    { x: 510, y: 410, w: 200, h: 24 },
    { x: 300, y: 280, w: 200, h: 24 }
];
const FLOOR_Y = PLATFORMS[0].y;
const SPAWN = { p1: 100, p2: 650 };

// Combat
const ATTACK_DAMAGE = 12;
const ATTACK_DURATION = 200;   // ms the attack pose/hitbox stays active
const ATTACK_COOLDOWN = 450;   // ms before you can attack again
const BLOCK_DAMAGE_MULTIPLIER = 0.25;
const MAX_HEALTH = 100;

// The game runs at a fixed 60 steps per second on every screen, so a 144Hz
// monitor doesn't make your bird faster, and each game can check the other's moves.
const STEP_MS = 1000 / 60;
const MAX_STEPS_PER_FRAME = 5;      // after the tab sleeps, don't fast-forward
const STATE_SEND_EVERY = 2;         // send our position 30 times a second
const ATTACK_TICKS = Math.round(ATTACK_DURATION / STEP_MS);
const COOLDOWN_TICKS = Math.round(ATTACK_COOLDOWN / STEP_MS);

// Anti-cheat: each game checks everything the other one says.
// Impossible moves give "strikes"; too many strikes ends the match.
const STRIKE_LIMIT = 8;
const STRIKE_DECAY_TICKS = 240;     // forgive one strike every 4 seconds
const HISTORY_TICKS = 60;           // remember our last second of positions (lag allowance)
const HIT_REPLY_TIMEOUT = 3000;     // a hit must be answered within this many ms
const ROUND_END_TIMEOUT = 3000;     // host must call a K.O. within this many ms

// Match: best of 3 rounds
const ROUNDS_TO_WIN = 2;
const ROUND_INTRO_TIME = 1500;  // "Round 2 ... Fight!" freeze
const ROUND_END_DELAY = 2500;   // K.O. screen before next round
const MATCH_OVER_DELAY = 1200;  // K.O. screen before the results popup

// Networking
const ROOM_CODE_LENGTH = 4;
const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I, avoids mix-ups
const ROOM_ID_PREFIX = 'bqx-';
const PUBLIC_ROOM_PREFIX = 'bqx-public-'; // random matches for players with accounts
const GUEST_ROOM_PREFIX = 'bqx-guest-';   // random matches for guests (no account)
const PROOF_TIMEOUT = 8000;               // ms to prove you really have an account

// Admin accounts and their tags. These are one-way fingerprints of the emails, never
// the emails themselves (get one with emailFingerprint("...") in the homepage's console).
// The database rules check the real emails,
// so editing this file can open the panel but can't make it work for anyone else.
const STAFF = {
    '52e73c3724b7f69fee22f699a0a2f69234e75f21e910400e03ac314b4ec610dc': 'Owner',
    'bb76fafa3d5cd9397a18faacfde7f4237f5d1c0201e62118b549f8d1c3e5fbb3': 'CoOwner',
    'f9161ea75107a674febeddf2155b18357f6d0af54afb93496522f7441ed409b0': 'CoOwner'
};
const TAG_COLORS = { Owner: '#ffb400', CoOwner: '#7fb2ff', Tester: '#5ee08a' };
const TESTER_USERNAME = 'tester'; // this @name always gets a Tester tag (can't be turned off)

// Practice bots. Higher levels think faster, attack and block more, wander less.
// Admin Abuse events: fun effects that admins schedule for everyone.
// Matches that START during an event get its effects for the whole match.
const EFFECTS = {
    lowGravity:   { label: 'Low Gravity',   gravity: 0.5 },
    superSpeed:   { label: 'Super Speed',   speed: 1.6 },
    doubleDamage: { label: 'Double Damage', damage: 2 },
    fastAttacks:  { label: 'Fast Attacks',  cooldown: 0.5 },
    partyMode:    { label: 'Party Mode',    party: true }
};
const NO_FX = Object.freeze({ gravity: 1, speed: 1, damage: 1, cooldown: 1, party: false });
const EVENT_LENGTHS = [15, 30, 60, 120, 240]; // minutes

const BOT_LEVELS = {
    easy:   { label: 'Easy',   thinkTicks: 30, attackChance: 0.03, blockChance: 0.10, wander: 0.35, jumpChance: 0.10 },
    normal: { label: 'Normal', thinkTicks: 16, attackChance: 0.08, blockChance: 0.30, wander: 0.15, jumpChance: 0.10 },
    hard:   { label: 'Hard',   thinkTicks: 8,  attackChance: 0.20, blockChance: 0.55, wander: 0.05, jumpChance: 0.15 }
};
const PUBLIC_ROOM_SLOTS = 10;
const JOIN_TIMEOUT = 6000;
const HELLO_TIMEOUT = 12000;              // ms for a new connection to open and say hello

// Profile (shared with ../index.html)
const ACCOUNT_KEY = 'birdQuestXAccount';
const NAME_KEY = 'birdQuestXName';
const NAME_MAX = 16;
const USERNAME_PATTERN = /^[a-z0-9_]{3,16}$/;
const FRIEND_CODE_LENGTH = 6;
const FRIEND_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/; // same letters as room codes: no 0/O/1/I

const ASSETS = '../BQX assets/';
const BIRD_KEY = 'birdQuestXBird';
const AVATAR_KEY = 'birdQuestXAvatar';    // also read by ../index.html
const AVATAR_SIZE = 96;                   // pictures are shrunk to 96x96
const AVATAR_MAX = 60000;                 // max characters of a saved picture
const AVATAR_PATTERN = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const DEFAULT_AVATAR = ASSETS + 'Game Assets/Birds/Chicken/Chicken Idle.png';

// Every playable bird. The art faces LEFT; the game mirrors it to face right.
// "fly" frames play in a loop while the bird is in the air. Every attack throws an egg.
const BIRDS = {
    chicken: {
        name: 'Chicken',
        idle: 'Game Assets/Birds/Chicken/Chicken Idle.png',
        fly: ['Game Assets/Birds/Chicken/Chicken Fly 1.png', 'Game Assets/Birds/Chicken/Chicken Fly 2.png'],
        pixelArt: true
    }
};
const FLY_FRAME_TICKS = 6; // switch flying frame 10 times a second

// Chicken eggs: fly straight forward until they hit a bird or go too far
const EGG_SPEED = 9;                                    // px per step
const EGG_RANGE = 360;                                  // px before the egg breaks
const EGG_LIFE_TICKS = Math.ceil(EGG_RANGE / EGG_SPEED);
const EGG_SIZE = 16;
const EGG_SRC = { x: 10, y: 17, w: 7, h: 8 };           // the egg inside Egg.png (32x32)
const NEST_SRC = { x: 9, y: 22, w: 13, h: 6 };          // the nest inside Nest.png (32x32)
const NEST_WIDTH = 60;

/* =====================================================================
   State
   ===================================================================== */

const ui = {};
let canvas, ctx;

let peer = null;
let connection = null;
let isHost = false;
let roomCode = '';
let randomMatchActive = false;
let randomMatchSlot = 1;
let joinTimer = null;
let lobbyAction = 0;      // goes up each time the player picks something in the lobby

let myName = 'Player';
let selectedCharacter = null;
let opponentName = 'Opponent';
let signedInUser = null;
let profileData = null;
let profileInitialization = Promise.resolve();
let friendRefs = [];
let currentFriends = {};
let incomingFriendRequests = {};
let myFriendCode = '';
let myAvatar = '';        // our profile picture ('' = default bird)
let pendingAvatar = null; // picture picked on the profile screen but not saved yet
let opponentAvatar = '';
let myHandle = '';        // our @name (accounts only)
let handleCheckTimer = null;
let screenBeforeProfile = 'profile';
let authKnown = false;    // true once Firebase has told us if we're signed in
let isBanned = false;
let adminRefs = [];
let staffTags = {};       // uid -> 'Owner' / 'CoOwner' for staff who turned their tag on
let fixedTags = {};       // uid -> 'Tester' (set by admins, the player can't turn it off)
let botMatch = false;     // playing a practice bot instead of a person
let fx = { ...NO_FX };    // effects for the current match
let abuseEvent = null;    // the scheduled Admin Abuse event, if any
const MY_FX_KEY = 'birdQuestXMyEffects';
const MY_FX_KEYS = ['lowGravity', 'superSpeed', 'doubleDamage', 'fastAttacks'];
let myEffects = {};       // admin's own effects, only for their own bird (see applyMyFx)
let roomParty = false;    // Party Mode switched on by an admin for just their room
const botState = { level: 'normal', nextThink: 0, plan: { dir: 0, jump: false, drop: false }, blockUntil: 0, lastSwingSeen: 0 };
let opponentUid = null;   // set once the opponent proved their account

// Who's on the other end of the connection, before the match starts
const peerInfo = { hello: false, verified: false, uid: null, challenge: null, proofTimer: null };

let loopRunning = false;
let simTick = 0;          // fixed steps since the match started
let stepAccumulator = 0;
let lastFrameTime = 0;
let lastDrawTime = 0;       // when the browser last let us draw (it stops in hidden tabs)
let backgroundClock = null;
let matchNo = 0;          // counts matches on this connection so old messages are ignored

// What we know about the opponent, used to spot impossible moves
const guard = {
    strikes: 0,
    tickBase: null,       // their first step number + when we got it (speed hack check)
    recvBase: 0,
    last: { tick: null, x: 0, y: 0 },
    rise: 0,              // how far they've risen since last standing on something
    swing: 0,             // their attack counter and the step it started on
    swingTick: -9999,
    hitSwings: new Set(), // their attacks that already hit us
    swingLog: new Map(),  // their recent attacks: swing -> where and when (for eggs)
    pendingHits: new Map(), // our hits waiting for an answer: swing -> time sent
    myHistory: [],
    oppBlockedAt: -Infinity,
    koSeenAt: null
};

// phase: 'idle' (not playing) | 'intro' | 'fight' | 'roundOver' | 'matchOver'
const match = {
    phase: 'idle',
    phaseTime: 0,
    round: 1,
    score: { p1: 0, p2: 0 },
    roundWinner: null,
    rematchMe: false,
    rematchThem: false,
    opponentLeft: false,
    endReason: null       // 'cheat' or 'kicked' when anti-cheat stopped the match
};

const sprites = {};
let skyImage = null;
let groundImage = null;
let eggImage = null;
let nestImage = null;
let eggs = [];            // eggs in the air: { owner, swing, dir, x, y, traveled, live }
let nests = [];           // x of each nest this round (birds start in them)

function makePlayer(x, facing) {
    return {
        x,
        y: FLOOR_Y - PLAYER_SIZE,
        vx: 0,
        vy: 0,
        onGround: true,
        character: 'chicken',
        facing,
        health: MAX_HEALTH,
        blocking: false,
        attacking: false,
        attackEndTick: 0,
        attackReadyTick: 0,
        swing: 0,
        swingTick: -9999,
        keys: { w: false, a: false, s: false, d: false },
        myFx: null        // an admin's own effects (only on their bird)
    };
}

const player1 = makePlayer(SPAWN.p1, 1);
const player2 = makePlayer(SPAWN.p2, -1);

const me = () => (isHost ? player1 : player2);
const them = () => (isHost ? player2 : player1);
const nameOf = (key) => ((key === 'p1') === isHost ? myName : opponentName);
// Account id behind each bird (only for signed-in players whose account was proven)
const uidOf = (key) => ((key === 'p1') === isHost ? (signedInUser && signedInUser.uid) : opponentUid);
const myKey = () => (isHost ? 'p1' : 'p2');

/* =====================================================================
   Setup
   ===================================================================== */

window.addEventListener('load', init);

function init() {
    canvas = document.getElementById('gameCanvas');
    ctx = canvas.getContext('2d');
    canvas.width = CANVAS_WIDTH;
    canvas.height = CANVAS_HEIGHT;

    [
        'profile-screen', 'menu-screen', 'game-screen',
        'user-badge', 'user-badge-name', 'user-badge-img', 'username-input', 'username-preview', 'username-status', 'confirm-character-btn',
        'name-screen', 'handle-input', 'avatar-preview', 'avatar-file', 'save-profile-btn', 'my-handle',
        'hud-p1-avatar', 'hud-p2-avatar',
        'player-id', 'copy-player-id-btn', 'add-friend-form', 'friend-player-id',
        'friends-status', 'friend-requests', 'friend-list',
        'connection-status', 'your-room-code', 'room-code', 'room-display',
        'hud-p1-name', 'hud-p2-name', 'hud-p1-pips', 'hud-p2-pips', 'hud-round',
        'match-over', 'match-result', 'match-score', 'match-stats', 'rematch-status', 'sfx-btn',
        'rematch-btn', 'new-opponent-btn', 'menu-btn', 'main-music', 'mode-note',
        'random-match-btn', 'create-room-btn', 'join-code-btn',
        'admin-panel', 'admin-stats', 'admin-find-form', 'admin-find-input', 'admin-status',
        'admin-found', 'admin-banned', 'admin-players', 'user-badge-tag', 'admin-tag-toggle', 'admin-tag-name',
        'bot-level', 'event-banner', 'hud-fx', 'abuse-current', 'abuse-start', 'abuse-length', 'abuse-message',
        'ffa-screen', 'ffa-code', 'ffa-host-btn', 'ffa-code-display', 'ffa-status', 'ffa-players',
        'ffa-host-controls', 'ffa-bot-level', 'ffa-start-btn', 'admin-fab'
    ].forEach(id => {
        ui[id.replace(/-(\w)/g, (_, c) => c.toUpperCase())] = document.getElementById(id);
    });

    Object.entries(BIRDS).forEach(([id, bird]) => {
        sprites[id] = { idle: loadImage(bird.idle), fly: bird.fly.map(loadImage) };
    });
    skyImage = loadImage('Game Assets/Fight Sky.jpg');
    groundImage = loadImage('Game Assets/ground.png');
    eggImage = loadImage('Game Assets/Egg.png');
    nestImage = loadImage('Game Assets/Nest.png');
    juice.setupJuice({ eggSize: EGG_SIZE, eggRange: EGG_RANGE, eggSpeed: EGG_SPEED });
    setupJuiceButtons();

    // Matchmaking waits until we know whether this player has an account
    [ui.randomMatchBtn, ui.createRoomBtn, ui.joinCodeBtn].forEach(b => { b.disabled = true; });

    setupProfile();
    setupFriends();
    setupAdminPanel();
    setupAbuseAdmin();
    setupMyEffects();
    setupEvents();
    setupFFA();
    setupChat();
    onAuthStateChanged(auth, handleAuthState);

    document.getElementById('random-match-btn').addEventListener('click', randomMatch);
    document.getElementById('create-room-btn').addEventListener('click', createRoom);
    document.getElementById('join-code-btn').addEventListener('click', joinRoom);
    document.getElementById('bot-match-btn').addEventListener('click', startBotMatch);
    ui.roomCode.addEventListener('keydown', (e) => { if (e.key === 'Enter') joinRoom(); });
    document.getElementById('back-to-character-btn').addEventListener('click', backToProfile);
    document.getElementById('leave-btn').addEventListener('click', leaveGame);

    ui.rematchBtn.addEventListener('click', requestRematch);
    ui.newOpponentBtn.addEventListener('click', findNewOpponent);
    ui.menuBtn.addEventListener('click', leaveGame);

    setupControls();
    setupMouseCombat();
    setupTouchControls();
}

function loadImage(path) {
    const img = new Image();
    img.src = ASSETS + path;
    return img;
}

function showScreen(name) {
    ui.ffaScreen.hidden = name !== 'ffa';
    ui.profileScreen.hidden = name !== 'profile';
    ui.nameScreen.hidden = name !== 'name';
    ui.menuScreen.hidden = name !== 'menu';
    ui.gameScreen.hidden = name !== 'game';
    ui.userBadge.hidden = name === 'game';
    document.body.classList.toggle('in-game', name === 'game');
    renderEventBanner();
    setTimeout(updateChatVisibility, 0); // after the match state settles
}

function currentScreen() {
    if (!ui.gameScreen.hidden) return 'game';
    if (!ui.menuScreen.hidden) return 'menu';
    if (!ui.nameScreen.hidden) return 'name';
    if (!ui.ffaScreen.hidden) return 'ffa';
    return 'profile';
}

/* =====================================================================
   Profile: username + bird
   ===================================================================== */

function cleanName(name) {
    let n = String(name || '');
    if (n.includes('@')) n = n.split('@')[0]; // don't show full emails
    return n.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
}

function usernameFromName(name) {
    return cleanName(name).toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, NAME_MAX)
        .replace(/_+$/g, '');
}

function setUsernameStatus(message, type = '') {
    ui.usernameStatus.textContent = message;
    ui.usernameStatus.dataset.type = type;
}

function usernameSaveErrorMessage(error) {
    const message = error && error.message ? error.message : String(error);
    if (/permission[_ ]denied/i.test(message)) {
        return 'Firebase denied this @name save. Publish the Realtime Database rules from accounts/firebase-database.rules.json in the Firebase console, then try again.';
    }
    return message;
}

function loadName() {
    try {
        const saved = cleanName(localStorage.getItem(NAME_KEY));
        if (saved) return saved;
        const account = JSON.parse(localStorage.getItem(ACCOUNT_KEY));
        const fromAccount = cleanName(account && account.username);
        if (fromAccount) return fromAccount;
    } catch (e) { /* ignore bad storage */ }
    return 'Player';
}

function saveName(name, handle) {
    try {
        localStorage.setItem(NAME_KEY, name);
        const storedAccount = localStorage.getItem(ACCOUNT_KEY);
        const account = storedAccount && storedAccount !== 'logged-out'
            ? JSON.parse(storedAccount)
            : {};
        account.username = name;
        account.handle = handle || '';
        localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
    } catch (e) { /* storage blocked */ }
}

/* ---------- Profile pictures ---------- */

function isValidAvatar(value) {
    return typeof value === 'string' && value.length <= AVATAR_MAX && AVATAR_PATTERN.test(value);
}

function avatarSrc(value) {
    return isValidAvatar(value) ? value : DEFAULT_AVATAR;
}

function loadLocalAvatar() {
    try {
        const saved = localStorage.getItem(AVATAR_KEY);
        return isValidAvatar(saved) ? saved : '';
    } catch (e) { return ''; }
}

function saveLocalAvatar(value) {
    try {
        if (value) localStorage.setItem(AVATAR_KEY, value);
        else localStorage.removeItem(AVATAR_KEY);
    } catch (e) { /* storage blocked or full */ }
}

// Shrink any picture to a small square (cropped from the middle) so it's quick to share
function imageToAvatar(img) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = AVATAR_SIZE;
    const c = canvas.getContext('2d');
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const side = Math.min(w, h);
    c.imageSmoothingEnabled = side >= AVATAR_SIZE; // keep tiny pixel art crisp
    c.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
    for (const [type, quality] of [['image/webp', 0.85], ['image/png'], ['image/jpeg', 0.8], ['image/jpeg', 0.5]]) {
        const data = canvas.toDataURL(type, quality);
        if (isValidAvatar(data)) return data;
    }
    throw new Error('That picture could not be used. Try a different one.');
}

function fileToAvatar(file) {
    return new Promise((resolve, reject) => {
        if (!file || !/^image\//.test(file.type)) return reject(new Error('Pick an image file.'));
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            URL.revokeObjectURL(url);
            try { resolve(imageToAvatar(img)); } catch (error) { reject(error); }
        };
        img.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error('That picture could not be opened.'));
        };
        img.src = url;
    });
}

function updateBadge() {
    ui.userBadgeImg.src = avatarSrc(myAvatar);
    ui.userBadgeName.textContent = myHandle ? `@${myHandle}` : (myName || 'Player');
    const myTags = tagsOf(signedInUser && signedInUser.uid);
    ui.userBadgeTag.hidden = !myTags.length;
    ui.userBadgeTag.textContent = myTags.join(' · ');
    ui.userBadgeTag.dataset.tag = myTags[0] || '';
    ui.myHandle.textContent = myHandle ? `@${myHandle}` : '-';
}

async function saveUsernameProfile(user, name, chosenUsername) {
    const username = chosenUsername || usernameFromName(name);
    if (!USERNAME_PATTERN.test(username)) {
        throw new Error('Your @name must be 3-16 letters, numbers, or underscores.');
    }

    const profileRef = ref(database, `users/${user.uid}/profile`);
    const profileSnapshot = await get(profileRef);
    const current = profileSnapshot.val();
    const hasTimestamp = current && Number.isFinite(current.nameChangedAt);
    const nameChanged = Boolean(current &&
        (current.name !== name || current.username !== username));
    if (signedInUser !== user) throw new Error('Your account changed. Please try again.');

    const usernameRef = ref(database, `usernames/${username}`);
    const existingClaim = await get(usernameRef);
    if (existingClaim.exists() && existingClaim.val() !== user.uid) {
        throw new Error(`@${username} is already taken.`);
    }

    let claim;
    try {
        claim = await runTransaction(usernameRef, (owner) => {
            if (owner === null || owner === user.uid) return user.uid;
            return;
        }, { applyLocally: false });
    } catch (error) {
        let latestClaim;
        try {
            latestClaim = await get(usernameRef);
        } catch (lookupError) {
            console.error('Could not inspect failed @name reservation:', lookupError);
        }
        if (latestClaim && latestClaim.exists() && latestClaim.val() !== user.uid) {
            throw new Error(`@${username} is already taken.`);
        }
        throw error;
    }
    if (!claim.committed) throw new Error(`@${username} is already taken.`);

    const nameChangedAt = nameChanged || !hasTimestamp ? serverTimestamp() : current.nameChangedAt;
    let profile = {
        playerId: user.uid,
        name,
        username,
        nameChangedAt
    };
    const profileNeedsUpdate = !current || current.playerId !== user.uid ||
        current.name !== name || current.username !== username ||
        current.nameChangedAt !== nameChangedAt;

    if (profileNeedsUpdate) {
        try {
            await set(profileRef, profile);
            const savedProfileSnapshot = await get(profileRef);
            profile = savedProfileSnapshot.val();
            if (!profile) throw new Error('Could not confirm your saved @name profile. Please try again.');
        } catch (error) {
            try {
                const latest = await get(profileRef);
                if (!latest.exists() || latest.val().username !== username) {
                    await runTransaction(usernameRef, (owner) =>
                        owner === user.uid ? null : undefined,
                    { applyLocally: false });
                }
            } catch (cleanupError) {
                console.error('Could not release unused @name reservation:', cleanupError);
            }
            throw error;
        }
    }

    let reservationWarning = '';
    const oldUsername = current && current.username;
    if (USERNAME_PATTERN.test(oldUsername || '') && oldUsername !== username) {
        const oldUsernameRef = ref(database, `usernames/${oldUsername}`);
        try {
            const oldUsernameSnapshot = await get(oldUsernameRef);
            if (oldUsernameSnapshot.val() === user.uid) {
                await remove(oldUsernameRef);
            }
        } catch (error) {
            console.error(`Could not release previous @${oldUsername}:`, error);
            reservationWarning = `@${username} was saved, but @${oldUsername} could not be released: ${error.message}`;
        }
    }

    profileData = profile;
    myName = name;
    myHandle = username;
    ui.usernameInput.value = name;
    ui.handleInput.value = username;
    updateBadge();
    saveName(name, username);

    if (user.displayName !== name) {
        try {
            await updateProfile(user, { displayName: name });
        } catch (error) {
            console.error('Could not sync Firebase display name:', error);
            setUsernameStatus(`@${username} was saved, but the account display name could not be synced: ${error.message}`, 'error');
            return profile;
        }
    }

    setUsernameStatus(
        reservationWarning || `Saved! Your @name is @${username}.`,
        reservationWarning ? 'error' : 'success'
    );
    return profile;
}

function setupProfile() {
    myName = loadName();
    myAvatar = loadLocalAvatar();
    ui.usernameInput.value = myName;
    updateBadge();

    // --- Bird screen: just pick a bird ---
    const cards = document.querySelectorAll('.character-card');
    cards.forEach(card => {
        card.addEventListener('click', () => {
            cards.forEach(c => c.classList.remove('selected'));
            card.classList.add('selected');
            selectedCharacter = card.dataset.character;
            try { localStorage.setItem(BIRD_KEY, selectedCharacter); } catch (e) { /* storage blocked */ }
            ui.confirmCharacterBtn.disabled = false;
        });
    });

    // Pick the bird used last time (or the first one)
    let savedBird = null;
    try { savedBird = localStorage.getItem(BIRD_KEY); } catch (e) { /* storage blocked */ }
    const startCard = [...cards].find(c => c.dataset.character === savedBird) || cards[0];
    if (startCard) startCard.click();

    ui.confirmCharacterBtn.addEventListener('click', () => {
        if (!selectedCharacter) return;
        showScreen('menu');
        ui.mainMusic.play().catch(() => {});
    });

    // --- Profile screen: opens when you press your name in the corner ---
    ui.userBadge.addEventListener('click', openProfileScreen);
    document.getElementById('close-profile-btn').addEventListener('click', closeProfileScreen);
    document.getElementById('logout-btn').addEventListener('click', logOut);
    ui.saveProfileBtn.addEventListener('click', saveProfile);

    ui.usernameInput.addEventListener('input', () => { setUsernameStatus('', ''); updateProfileForm(); });
    ui.handleInput.addEventListener('input', () => {
        // @names are lowercase letters, numbers and underscores
        const cleaned = ui.handleInput.value.toLowerCase().replace(/^@/, '').replace(/[^a-z0-9_]/g, '');
        if (cleaned !== ui.handleInput.value) ui.handleInput.value = cleaned;
        setUsernameStatus('', '');
        updateProfileForm();
    });
    [ui.usernameInput, ui.handleInput].forEach(input => input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !ui.saveProfileBtn.disabled) saveProfile();
        if (e.key === 'Escape') closeProfileScreen();
    }));

    ui.avatarFile.addEventListener('change', async () => {
        const file = ui.avatarFile.files[0];
        ui.avatarFile.value = '';
        if (!file) return;
        try {
            setPendingAvatar(await fileToAvatar(file));
            setUsernameStatus('Press Save to keep this picture.', 'info');
        } catch (error) {
            setUsernameStatus(error.message, 'error');
        }
    });
    document.getElementById('avatar-remove-btn').addEventListener('click', () => {
        setPendingAvatar('');
        setUsernameStatus('Press Save to remove your picture.', 'info');
    });
    document.querySelectorAll('.avatar-preset').forEach(button => {
        button.addEventListener('click', () => {
            try {
                setPendingAvatar(imageToAvatar(button.querySelector('img')));
                setUsernameStatus('Press Save to keep this picture.', 'info');
            } catch (error) {
                setUsernameStatus(error.message, 'error');
            }
        });
    });
}

// Sign out and forget this device's account, then go back to the login page
async function logOut() {
    const btn = document.getElementById('logout-btn');
    if (!confirm(signedInUser ? 'Log out of your account?' : 'Stop playing as a guest?')) return;
    btn.disabled = true;
    if (ffa.active) leaveFFA('', true);
    closeNetwork();
    try {
        if (signedInUser) await signOut(auth);
    } catch (error) {
        console.error('Could not sign out:', error);
        setUsernameStatus(`Could not log out: ${error.message}`, 'error');
        btn.disabled = false;
        return;
    }
    clearSavedAccount();
    location.href = '../index.html'; // the title menu, where Play signs in with the site account
}

// Everything this device remembers about who's playing (also cleared by ../index.html)
function clearSavedAccount() {
    ['birdQuestXAccount', 'birdQuestXGuest', NAME_KEY, AVATAR_KEY].forEach(key => {
        try { localStorage.removeItem(key); } catch (e) { /* storage blocked */ }
    });
}

function openProfileScreen() {
    const screen = currentScreen();
    if (screen === 'game' || screen === 'name') return;
    screenBeforeProfile = screen;
    pendingAvatar = null;
    ui.avatarPreview.src = avatarSrc(myAvatar);
    ui.usernameInput.value = myName;
    ui.handleInput.value = myHandle;
    setUsernameStatus('', '');
    document.getElementById('logout-btn').textContent = signedInUser ? 'Log Out' : 'Stop Playing as Guest';
    showScreen('name');
    updateProfileForm();
    ui.usernameInput.focus();
}

function closeProfileScreen() {
    if (currentScreen() !== 'name') return;
    pendingAvatar = null;
    showScreen(screenBeforeProfile);
}

function setPendingAvatar(value) {
    pendingAvatar = value;
    ui.avatarPreview.src = avatarSrc(value);
    updateProfileForm();
}

// Check the form and, for accounts, whether the @name is free (live, as you type)
function updateProfileForm() {
    const name = cleanName(ui.usernameInput.value);
    const handle = ui.handleInput.value;
    const showHandle = (message, type) => {
        ui.usernamePreview.textContent = message;
        ui.usernamePreview.dataset.type = type || '';
    };
    clearTimeout(handleCheckTimer);

    if (!signedInUser) {
        ui.handleInput.disabled = true;
        ui.handleInput.placeholder = 'sign in to get one';
        showHandle('Guests don\'t get an @name. Sign in to get one.', '');
        ui.saveProfileBtn.disabled = !name;
        return;
    }
    ui.handleInput.disabled = false;
    ui.handleInput.placeholder = 'yourname';

    if (!USERNAME_PATTERN.test(handle)) {
        showHandle('Your @name needs 3-16 letters, numbers or underscores.', 'error');
        ui.saveProfileBtn.disabled = true;
        return;
    }
    if (handle === myHandle) {
        showHandle(`@${handle} is yours.`, 'success');
        ui.saveProfileBtn.disabled = !name;
        return;
    }

    ui.saveProfileBtn.disabled = true;
    showHandle(`Checking @${handle}...`, '');
    handleCheckTimer = setTimeout(async () => {
        try {
            const owner = (await get(ref(database, `usernames/${handle}`))).val();
            if (ui.handleInput.value !== handle) return; // they kept typing
            if (owner && owner !== signedInUser.uid) {
                showHandle(`@${handle} is taken. Try another one.`, 'error');
                ui.saveProfileBtn.disabled = true;
            } else {
                showHandle(`@${handle} is available!`, 'success');
                ui.saveProfileBtn.disabled = !cleanName(ui.usernameInput.value);
            }
        } catch (error) {
            showHandle(usernameSaveErrorMessage(error), 'error');
        }
    }, 350);
}

async function saveProfile() {
    const name = cleanName(ui.usernameInput.value);
    if (!name) return;
    ui.saveProfileBtn.disabled = true;
    setUsernameStatus('Saving...', 'info');
    try {
        if (signedInUser) {
            await profileInitialization;
            if (name !== myName || ui.handleInput.value !== myHandle) {
                await saveUsernameProfile(signedInUser, name, ui.handleInput.value);
            }
            if (pendingAvatar !== null) {
                await set(ref(database, `users/${signedInUser.uid}/avatar`), pendingAvatar || null);
            }
        } else {
            myName = name;
            saveName(name, '');
        }
        if (pendingAvatar !== null) {
            myAvatar = pendingAvatar;
            saveLocalAvatar(myAvatar);
            pendingAvatar = null;
        }
        updateBadge();
        setUsernameStatus('Saved!', 'success');
        setTimeout(() => { if (currentScreen() === 'name') closeProfileScreen(); }, 600);
    } catch (error) {
        setUsernameStatus(usernameSaveErrorMessage(error), 'error');
    } finally {
        updateProfileForm();
    }
}

// New account: use an @name made from their name, adding numbers if it's taken
async function claimStartingUsername(user, name) {
    let base = usernameFromName(name);
    if (!USERNAME_PATTERN.test(base)) base = 'player';
    base = base.slice(0, 11);
    const tries = [base];
    for (let i = 0; i < 6; i++) tries.push(`${base}${Math.floor(1000 + Math.random() * 9000)}`);
    for (const username of tries) {
        if (!USERNAME_PATTERN.test(username)) continue;
        try {
            return await saveUsernameProfile(user, name, username);
        } catch (error) {
            if (!/already taken/.test(error.message)) throw error;
        }
    }
    throw new Error('Could not find a free @name. Open your profile to pick one.');
}

function setupFriends() {
    ui.addFriendForm.addEventListener('submit', sendFriendRequest);
    ui.copyPlayerIdBtn.addEventListener('click', copyPlayerId);
}

async function handleAuthState(user) {
    authKnown = true;
    isBanned = false;
    closeAdminPanel();
    updateModeNote(user);
    friendRefs.forEach(path => off(ref(database, path)));
    friendRefs = [];
    signedInUser = user;
    updateAdminFab();
    const staffChecked = checkStaffRole(user);
    staffTags = {};
    fixedTags = {};
    profileData = null;
    profileInitialization = Promise.resolve();
    currentFriends = {};
    incomingFriendRequests = {};
    renderFriends();

    ui.copyPlayerIdBtn.disabled = !user;
    ui.addFriendForm.querySelector('button').disabled = !user;
    ui.friendPlayerId.disabled = !user;
    myFriendCode = '';
    ui.playerId.textContent = user ? 'Loading...' : 'Sign in to load';
    ui.copyPlayerIdBtn.disabled = true;
    if (!user) {
        myHandle = '';
        updateBadge();
        setUsernameStatus('', '');
        showFriendsMessage('Sign in with your account to use friends.', 'error');
        return;
    }

    profileInitialization = (async () => {
        const profileRef = ref(database, `users/${user.uid}/profile`);
        const profileSnapshot = await get(profileRef);
        if (signedInUser !== user) return;
        const existing = profileSnapshot.val();
        const name = cleanName(existing && (existing.name || existing.username) ||
            user.displayName || user.email || loadName()) || `Player_${user.uid.slice(0, 8)}`;
        if (existing && USERNAME_PATTERN.test(existing.username || '')) {
            await saveUsernameProfile(user, name, existing.username);
        } else {
            await claimStartingUsername(user, name);
        }
        // Profile picture saved on this account
        try {
            const avatar = (await get(ref(database, `users/${user.uid}/avatar`))).val();
            if (signedInUser === user) {
                myAvatar = isValidAvatar(avatar) ? avatar : '';
                saveLocalAvatar(myAvatar);
                updateBadge();
            }
        } catch (error) {
            console.error('Could not load profile picture:', error);
        }
    })();

    try {
        await staffChecked;
        await profileInitialization;
    } catch (error) {
        profileInitialization = Promise.resolve();
        setUsernameStatus(`Could not load your @name: ${usernameSaveErrorMessage(error)}`, 'error');
        showFriendDatabaseError(error);
        return;
    }

    if (signedInUser !== user) return;
    try {
        await set(ref(database, `playerIds/${user.uid}`), user.uid);
        const code = await getOrCreateFriendCode(user);
        if (signedInUser !== user) return;
        myFriendCode = code;
        ui.playerId.textContent = code;
        ui.copyPlayerIdBtn.disabled = false;
        const friendsPath = `users/${user.uid}/friends`;
        const requestsPath = `friendRequests/${user.uid}`;
        const bannedPath = `banned/${user.uid}`;
        friendRefs = [friendsPath, requestsPath, bannedPath, 'staffTags', 'fixedTags'];
        listenForStaffTags(user);
        onValue(ref(database, bannedPath), (snapshot) => {
            isBanned = snapshot.exists();
            updateModeNote(signedInUser);
        }, (error) => console.error('Could not check ban status:', error));
        onValue(ref(database, friendsPath), (snapshot) => {
            currentFriends = snapshot.val() || {};
            renderFriends();
        }, showFriendDatabaseError);
        onValue(ref(database, requestsPath), (snapshot) => {
            incomingFriendRequests = snapshot.val() || {};
            renderFriends();
        }, showFriendDatabaseError);
        showFriendsMessage('', '');
    } catch (error) {
        showFriendDatabaseError(error);
    }
}

// Each account gets one short code like K7QX2M that friends can type in
async function getOrCreateFriendCode(user) {
    const mineRef = ref(database, `users/${user.uid}/friendCode`);
    const existing = (await get(mineRef)).val();
    if (FRIEND_CODE_PATTERN.test(existing || '')) {
        const owner = (await get(ref(database, `friendCodes/${existing}`))).val();
        if (owner === user.uid) return existing;
    }
    for (let attempt = 0; attempt < 8; attempt++) {
        let code = '';
        for (let i = 0; i < FRIEND_CODE_LENGTH; i++) {
            code += ROOM_CODE_CHARS.charAt(Math.floor(Math.random() * ROOM_CODE_CHARS.length));
        }
        const claim = await runTransaction(ref(database, `friendCodes/${code}`),
            (owner) => (owner === null ? user.uid : undefined), { applyLocally: false });
        if (claim.committed) {
            await set(mineRef, code);
            return code;
        }
    }
    throw new Error('Could not create a friend code. Please reload and try again.');
}

// Turn whatever the player typed (friend code, @name or old Player ID) into an account id
async function findPlayer(input) {
    const text = input.trim();
    const code = text.toUpperCase().replace(/[\s-]/g, '');
    if (!text.startsWith('@') && FRIEND_CODE_PATTERN.test(code)) {
        const owner = (await get(ref(database, `friendCodes/${code}`))).val();
        if (owner) return owner;
    }
    const username = text.replace(/^@/, '').toLowerCase();
    if (USERNAME_PATTERN.test(username)) {
        const owner = (await get(ref(database, `usernames/${username}`))).val();
        if (owner) return owner;
    }
    if (/^[A-Za-z0-9_-]{20,128}$/.test(text)) {
        const owner = (await get(ref(database, `playerIds/${text}`))).val();
        if (owner) return owner;
    }
    return null;
}

async function sendFriendRequest(event) {
    event.preventDefault();
    if (!signedInUser) return showFriendsMessage('Sign in to add friends.', 'error');

    const input = ui.friendPlayerId.value.trim();
    if (!input) return showFriendsMessage('Enter a friend code or @name.', 'error');

    showFriendsMessage('Looking up player...', 'info');
    try {
        const recipientUid = await findPlayer(input);
        if (!recipientUid) {
            return showFriendsMessage('No player found with that code or @name.', 'error');
        }
        if (recipientUid === signedInUser.uid) {
            return showFriendsMessage("That's you! Send your code to a friend instead.", 'error');
        }
        if (currentFriends[recipientUid]) {
            return showFriendsMessage('You are already friends.', 'info');
        }
        if (incomingFriendRequests[recipientUid]) {
            return showFriendsMessage('This player already sent you a request. Accept it below.', 'info');
        }
        const recipientRegistered = (await get(ref(database, `playerIds/${recipientUid}`))).exists();
        if (!recipientRegistered) {
            return showFriendsMessage('That player needs to open the game once before you can add them.', 'error');
        }

        const requestRef = ref(database, `friendRequests/${recipientUid}/${signedInUser.uid}`);
        await set(requestRef, { createdAt: Date.now() });
        ui.friendPlayerId.value = '';
        showFriendsMessage('Friend request sent!', 'success');
    } catch (error) {
        showFriendDatabaseError(error);
    }
}

async function copyPlayerId() {
    if (!signedInUser || !myFriendCode) return;
    try {
        await navigator.clipboard.writeText(myFriendCode);
        showFriendsMessage('Friend code copied.', 'success');
    } catch (error) {
        showFriendsMessage('Could not copy the code. Select and copy it instead.', 'error');
    }
}

function renderFriends() {
    if (!ui.friendList || !ui.friendRequests) return;
    ui.friendRequests.replaceChildren();
    ui.friendList.replaceChildren();

    Object.keys(incomingFriendRequests).forEach(senderUid => {
        const row = makeFriendEntry(senderUid);
        const accept = makeFriendAction('Accept', async () => {
            try {
                await update(ref(database), {
                    [`users/${signedInUser.uid}/friends/${senderUid}`]: true,
                    [`users/${senderUid}/friends/${signedInUser.uid}`]: true
                });
                await remove(ref(database, `friendRequests/${signedInUser.uid}/${senderUid}`));
                // If we had also sent them a request, clear it so it doesn't linger
                remove(ref(database, `friendRequests/${senderUid}/${signedInUser.uid}`)).catch(() => {});
                showFriendsMessage('Friend request accepted.', 'success');
            } catch (error) {
                showFriendDatabaseError(error);
            }
        });
        const decline = makeFriendAction('Decline', async () => {
            try {
                await remove(ref(database, `friendRequests/${signedInUser.uid}/${senderUid}`));
            } catch (error) {
                showFriendDatabaseError(error);
            }
        });
        row.append(accept, decline);
        ui.friendRequests.appendChild(row);
    });

    Object.keys(currentFriends).forEach(async friendUid => {
        const row = document.createElement('li');
        row.className = 'friend-entry';
        const label = document.createElement('span');
        label.textContent = 'Loading friend...';
        row.appendChild(label);
        row.appendChild(makeFriendAction('Remove', async () => {
            try {
                await update(ref(database), {
                    [`users/${signedInUser.uid}/friends/${friendUid}`]: null,
                    [`users/${friendUid}/friends/${signedInUser.uid}`]: null
                });
                showFriendsMessage('Friend removed.', 'success');
            } catch (error) {
                showFriendDatabaseError(error);
            }
        }));
        ui.friendList.appendChild(row);
        fillPlayerLabel(row, label, friendUid);
    });
}

// Show a player's picture, name and @name in a list row
async function fillPlayerLabel(row, label, uid) {
    try {
        const [profileSnapshot, avatarSnapshot] = await Promise.all([
            get(ref(database, `users/${uid}/profile`)),
            get(ref(database, `users/${uid}/avatar`))
        ]);
        if (!row.isConnected) return;
        const profile = profileSnapshot.val() || {};
        const img = document.createElement('img');
        img.className = 'mini-avatar';
        img.alt = '';
        img.src = avatarSrc(avatarSnapshot.val());
        const name = document.createElement('span');
        name.textContent = profile.name || 'Player';
        const handle = document.createElement('code');
        handle.textContent = `@${profile.username || 'unknown'}`;
        label.replaceChildren(img, name, ...makeTagPills(uid), handle);
    } catch (error) {
        label.textContent = 'Could not load player.';
        showFriendDatabaseError(error);
    }
}

function makeFriendEntry(uid) {
    const row = document.createElement('li');
    row.className = 'friend-entry';
    const label = document.createElement('span');
    label.textContent = 'Loading player...';
    row.appendChild(label);
    // Wait until the row is on the page, then load the player
    setTimeout(() => fillPlayerLabel(row, label, uid), 0);
    return row;
}

function makeFriendAction(text, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-small';
    button.textContent = text;
    button.addEventListener('click', action);
    return button;
}

function showFriendsMessage(message, type) {
    ui.friendsStatus.textContent = message;
    ui.friendsStatus.dataset.type = type || '';
}

function showFriendDatabaseError(error) {
    console.error('Friend system error:', error);
    showFriendsMessage('Friend system unavailable. Check your Firebase database setup and rules.', 'error');
}

function backToProfile() {
    closeProfileScreen();
    newLobbyAction();
    randomMatchActive = false;
    closeNetwork();
    resetLobbyUi();
    showScreen('profile');
}

/* =====================================================================
   Networking
   ===================================================================== */

function generateRoomCode() {
    let code = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        code += ROOM_CODE_CHARS.charAt(Math.floor(Math.random() * ROOM_CODE_CHARS.length));
    }
    return code;
}

// Call when the player picks any way to play. Cancels an FFA room we're still joining, and
// lets slow lookups notice (their number is out of date) that the player moved on.
function newLobbyAction() {
    if (ffa.active) leaveFFA('', true);
    return ++lobbyAction;
}

function createRoom() {
    newLobbyAction();
    randomMatchActive = false;
    closeNetwork();
    isHost = true;

    const code = generateRoomCode();
    showStatus('Creating room...', 'info');

    const currentPeer = new Peer(ROOM_ID_PREFIX + code);
    peer = currentPeer;

    currentPeer.on('open', () => {
        if (peer !== currentPeer) return;
        roomCode = code;
        ui.yourRoomCode.hidden = false;
        ui.yourRoomCode.innerHTML = 'Share this code with your friend:<strong></strong>';
        ui.yourRoomCode.querySelector('strong').textContent = code;
        showStatus('Waiting for player to join...', 'info');
    });

    currentPeer.on('connection', (conn) => {
        if (peer !== currentPeer) return conn.close();
        if (connection) return rejectBusy(conn);
        handleConnection(conn);
    });

    currentPeer.on('error', (err) => {
        if (peer !== currentPeer) return;
        if (err.type === 'unavailable-id') {
            createRoom(); // room code collision - try a fresh one
        } else {
            showStatus('Connection error: ' + err.type, 'error');
        }
    });
}

function joinRoom() {
    const code = ui.roomCode.value.trim().toUpperCase();
    if (!code) {
        showStatus('Please enter a room code', 'error');
        return;
    }

    newLobbyAction();
    randomMatchActive = false;
    closeNetwork();
    isHost = false;
    roomCode = code;
    ui.yourRoomCode.hidden = true;
    showStatus('Connecting to room...', 'info');

    const currentPeer = new Peer();
    peer = currentPeer;

    currentPeer.on('open', () => {
        if (peer !== currentPeer) return;
        handleConnection(currentPeer.connect(ROOM_ID_PREFIX + code, { reliable: true }));
    });

    currentPeer.on('error', (err) => {
        if (peer !== currentPeer) return;
        showStatus(err.type === 'peer-unavailable'
            ? 'Room not found. Check the code and try again.'
            : 'Connection error: ' + err.type, 'error');
    });
}

// Random match: try to hold public slot 1..N as the waiting host.
// If a slot is already held, connect to whoever holds it instead.
function randomMatch() {
    newLobbyAction();
    closeNetwork();
    randomMatchActive = true;
    ui.yourRoomCode.hidden = true;
    showStatus('Searching for a random player...', 'info');
    claimRandomRoom(1);
}

function claimRandomRoom(slot) {
    if (!randomMatchActive) return;
    if (slot > PUBLIC_ROOM_SLOTS) {
        randomMatchActive = false;
        showStatus('No random matches are available right now. Please try again.', 'error');
        return;
    }

    closeNetwork();
    randomMatchSlot = slot;
    const currentPeer = new Peer(randomRoomPrefix() + slot);
    peer = currentPeer;

    currentPeer.on('open', () => {
        if (peer !== currentPeer || !randomMatchActive) return;
        isHost = true;
        roomCode = 'PUBLIC';
        showStatus('Waiting for a random player...', 'info');
    });

    currentPeer.on('connection', (conn) => {
        if (peer !== currentPeer) return conn.close();
        if (connection || !randomMatchActive) return rejectBusy(conn);
        isHost = true;
        roomCode = 'PUBLIC';
        handleConnection(conn);
    });

    currentPeer.on('error', (err) => {
        if (peer !== currentPeer || !randomMatchActive) return;
        if (err.type === 'unavailable-id') {
            joinRandomRoom(slot);
        } else {
            randomMatchActive = false;
            showStatus('Random match connection error: ' + err.type, 'error');
        }
    });
}

function joinRandomRoom(slot) {
    if (!randomMatchActive) return;
    closeNetwork();
    isHost = false;
    roomCode = 'PUBLIC';

    const currentPeer = new Peer();
    peer = currentPeer;

    currentPeer.on('open', () => {
        if (peer !== currentPeer || !randomMatchActive) return;
        const conn = currentPeer.connect(randomRoomPrefix() + slot, { reliable: true });
        handleConnection(conn);
        conn.on('open', clearJoinTimer);
    });

    currentPeer.on('error', (err) => {
        if (peer !== currentPeer || !randomMatchActive) return;
        if (err.type === 'peer-unavailable') {
            tryNextRandomRoom(slot);
        } else {
            randomMatchActive = false;
            showStatus('Random match connection error: ' + err.type, 'error');
        }
    });

    // If whoever holds this slot never answers, move on instead of hanging
    clearJoinTimer();
    joinTimer = setTimeout(() => {
        if (peer === currentPeer && randomMatchActive) tryNextRandomRoom(slot);
    }, JOIN_TIMEOUT);
}

function updateModeNote(user) {
    ui.ffaHostBtn.hidden = !staffRole(user);
    updateAdminFab();
    const blocked = !!user && isBanned;
    [ui.randomMatchBtn, ui.createRoomBtn, ui.joinCodeBtn].forEach(b => { b.disabled = blocked; });
    if (blocked) {
        ui.modeNote.dataset.mode = 'guest';
        ui.modeNote.textContent = 'This account is banned from online matches.';
        return;
    }
    ui.modeNote.dataset.mode = user ? 'account' : 'guest';
    ui.modeNote.textContent = user
        ? "Signed in: you'll only be matched with players who have accounts."
        : 'Playing as a guest: you can only play other guests. Sign in to play people with accounts.';
}

/* =====================================================================
   Admin panel (press \). Only the admin account can open it, and the
   database rules only let that account read all players or ban anyone.
   ===================================================================== */

let staffCheck = { user: null, role: null }; // filled in by checkStaffRole after signing in

function staffRole(user = signedInUser) {
    if (!user || !user.emailVerified || staffCheck.user !== user) return null;
    return staffCheck.role;
}

// Must make the same code as emailFingerprint in the site's index.html
async function checkStaffRole(user) {
    if (!user || !user.email) return;
    try {
        const bytes = new TextEncoder().encode('idleos:' + user.email.trim().toLowerCase());
        const hash = await crypto.subtle.digest('SHA-256', bytes);
        const code = [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
        if (signedInUser !== user) return;
        staffCheck = { user, role: STAFF[code] || null };
        updateModeNote(user);
    } catch (error) {
        console.error('Could not check staff role:', error);
    }
}

function isAdmin(user = signedInUser) {
    return !!staffRole(user);
}

// The Admin button on the left: always there for staff (phones and tablets have no \ key).
function updateAdminFab() {
    const fab = ui.adminFab;
    if (!fab) return;
    fab.hidden = !isAdmin();
    const open = !ui.adminPanel.hidden;
    fab.textContent = open ? 'Admin: On' : 'Admin: Off';
    fab.classList.toggle('on', open);
    fab.setAttribute('aria-pressed', String(open));
}

async function onAdminFab() {
    if (!isAdmin()) return;
    if (ui.adminPanel.hidden) openAdminPanel();
    else closeAdminPanel();
}


// Every tag a player shows: their staff tag (if switched on) and a permanent Tester tag
function tagsOf(uid) {
    if (!uid) return [];
    const tags = [];
    if (staffTags[uid] === 'Owner' || staffTags[uid] === 'CoOwner') tags.push(staffTags[uid]);
    if (fixedTags[uid] === 'Tester') tags.push('Tester');
    return tags;
}

// Small "Owner" / "CoOwner" / "Tester" pills
function makeTagPills(uid) {
    return tagsOf(uid).map(tag => {
        const pill = document.createElement('span');
        pill.className = 'staff-tag';
        pill.dataset.tag = tag;
        pill.textContent = tag;
        return pill;
    });
}

function setNameWithTag(el, name, uid) {
    el.replaceChildren(document.createTextNode(name), ...makeTagPills(uid));
}

function listenForStaffTags(user) {
    const refresh = () => {
        updateBadge();
        if (match.phase !== 'idle') updateHud();
    };
    onValue(ref(database, 'staffTags'), (snapshot) => {
        if (signedInUser !== user) return;
        staffTags = snapshot.val() || {};
        if (ui.adminTagToggle) ui.adminTagToggle.checked = !!staffTags[user.uid];
        refresh();
    }, (error) => console.error('Could not load staff tags:', error));
    onValue(ref(database, 'fixedTags'), (snapshot) => {
        if (signedInUser !== user) return;
        fixedTags = snapshot.val() || {};
        refresh();
        if (ui.adminPanel && !ui.adminPanel.hidden) openAdminPanel(); // redraw buttons
    }, (error) => console.error('Could not load tester tags:', error));
}

// Admins only: make sure whoever owns @tester has the Tester tag
async function ensureTesterTag() {
    try {
        const uid = (await get(ref(database, `usernames/${TESTER_USERNAME}`))).val();
        if (uid && fixedTags[uid] !== 'Tester') {
            await set(ref(database, `fixedTags/${uid}`), 'Tester');
        }
    } catch (error) {
        console.error('Could not give @tester the Tester tag:', error);
    }
}

function setupAdminPanel() {
    ui.adminFab.addEventListener('click', onAdminFab);
    window.addEventListener('keydown', (e) => {
        if (e.key !== '\\' || e.repeat || isTyping(e)) return;
        if (!isAdmin()) return;
        e.preventDefault();
        if (ui.adminPanel.hidden) openAdminPanel();
        else closeAdminPanel();
    });
    document.getElementById('admin-close-btn').addEventListener('click', closeAdminPanel);
    document.querySelectorAll('[data-power-all]').forEach(button => {
        button.addEventListener('click', () => {
            const [who, action] = button.dataset.powerAll.split(':');
            roomPower(who, action);
        });
    });
    ui.adminFindForm.addEventListener('submit', adminFindPlayer);

    // Turn your own Owner / CoOwner tag on or off
    ui.adminTagToggle.addEventListener('change', async () => {
        const role = staffRole();
        if (!role) return;
        const on = ui.adminTagToggle.checked;
        try {
            await set(ref(database, `staffTags/${signedInUser.uid}`), on ? role : null);
            showAdminMessage(on ? `Your ${role} tag is showing.` : `Your ${role} tag is hidden.`, 'success');
        } catch (error) {
            ui.adminTagToggle.checked = !on;
            showAdminMessage(`Could not change your tag: ${error.message}. Publish the database rules.`, 'error');
        }
    });
}

function openAdminPanel() {
    if (!isAdmin()) return;
    ui.adminPanel.hidden = false;
    updateAdminFab();
    renderRoomPowers();
    ui.adminTagName.textContent = staffRole();
    ui.adminTagToggle.checked = !!staffTags[signedInUser.uid];
    ensureTesterTag();
    adminRefs.forEach(path => off(ref(database, path)));
    adminRefs = ['users', 'banned'];
    let users = {};
    let banned = {};
    const render = () => renderAdminLists(users, banned);
    onValue(ref(database, 'users'), (snapshot) => { users = snapshot.val() || {}; render(); },
        (error) => showAdminMessage(`Could not load players: ${error.message}. Publish the database rules.`, 'error'));
    onValue(ref(database, 'banned'), (snapshot) => { banned = snapshot.val() || {}; render(); },
        (error) => showAdminMessage(`Could not load bans: ${error.message}`, 'error'));
}

function closeAdminPanel() {
    if (!ui.adminPanel) return;
    ui.adminPanel.hidden = true;
    adminRefs.forEach(path => off(ref(database, path)));
    adminRefs = [];
    updateAdminFab();
}

function showAdminMessage(message, type) {
    ui.adminStatus.textContent = message;
    ui.adminStatus.dataset.type = type || '';
}

function renderAdminLists(users, banned) {
    const uids = Object.keys(users);
    const bannedUids = Object.keys(banned);
    ui.adminStats.textContent = `${uids.length} players · ${bannedUids.length} banned`;

    const byName = (a, b) => adminLabel(users[a]).localeCompare(adminLabel(users[b]));
    ui.adminPlayers.replaceChildren(...uids.sort(byName).map(uid => makeAdminRow(uid, users[uid], !!banned[uid])));
    ui.adminBanned.replaceChildren(...bannedUids.sort(byName).map(uid => makeAdminRow(uid, users[uid], true)));
}

function adminAvatar(user) {
    const img = document.createElement('img');
    img.className = 'mini-avatar';
    img.alt = '';
    img.src = avatarSrc(user && user.avatar);
    return img;
}

function adminLabel(user) {
    const profile = (user && user.profile) || {};
    return `${profile.name || 'Player'} @${profile.username || 'unknown'}`;
}

function makeAdminRow(uid, user, banned) {
    const row = document.createElement('li');
    row.className = 'admin-row' + (banned ? ' is-banned' : '');
    const label = document.createElement('span');
    const text = document.createElement('span');
    text.textContent = adminLabel(user) + (banned ? ' (banned)' : '');
    const code = document.createElement('code');
    code.textContent = (user && user.friendCode) || uid.slice(0, 8);
    label.append(adminAvatar(user), text, ...makeTagPills(uid), code);
    row.appendChild(label);

    // Take down a bad profile picture
    if (user && isValidAvatar(user.avatar) && uid !== signedInUser.uid) {
        row.appendChild(makeFriendAction('Remove pic', async () => {
            if (!confirm(`Remove ${adminLabel(user)}'s profile picture?`)) return;
            try {
                await set(ref(database, `users/${uid}/avatar`), null);
                showAdminMessage(`Removed ${adminLabel(user)}'s picture.`, 'success');
            } catch (error) {
                showAdminMessage(`Could not remove the picture: ${error.message}`, 'error');
            }
        }));
    }

    if (uid !== signedInUser.uid) {
        row.appendChild(makeFriendAction(banned ? 'Unban' : 'Ban', async () => {
            if (!banned && !confirm(`Ban ${adminLabel(user)} from online matches?`)) return;
            try {
                await set(ref(database, `banned/${uid}`), banned ? null : true);
                showAdminMessage(`${adminLabel(user)} ${banned ? 'unbanned' : 'banned'}.`, 'success');
            } catch (error) {
                showAdminMessage(`Could not change the ban: ${error.message}`, 'error');
            }
        }));

        // Give or take the Tester tag (the @tester account always keeps it)
        const isTester = fixedTags[uid] === 'Tester';
        const isTesterAccount = user && user.profile && user.profile.username === TESTER_USERNAME;
        if (!(isTester && isTesterAccount)) {
            row.appendChild(makeFriendAction(isTester ? 'Take Tester' : 'Give Tester', async () => {
                try {
                    await set(ref(database, `fixedTags/${uid}`), isTester ? null : 'Tester');
                    showAdminMessage(`${adminLabel(user)} ${isTester ? 'is no longer a Tester' : 'is now a Tester'}.`, 'success');
                } catch (error) {
                    showAdminMessage(`Could not change the Tester tag: ${error.message}`, 'error');
                }
            }));
        }

        const removeBtn = makeFriendAction('Remove', () => adminRemoveAccount(uid, user));
        removeBtn.classList.add('btn-danger-text');
        row.appendChild(removeBtn);
    }
    return row;
}

// Delete everything the game stores about a player (not a ban: they can sign up again).
// Their Firebase sign-in itself can only be deleted in the Firebase console.
async function adminRemoveAccount(uid, user) {
    if (!isAdmin() || uid === signedInUser.uid) return;
    const label = adminLabel(user);
    if (!confirm(`Remove ${label}'s account?\n\nThis deletes their profile, @name, picture, friend code, friends and friend requests. It is not a ban: they can sign up again.\n\nThis can't be undone.`)) return;

    showAdminMessage(`Removing ${label}...`, 'info');
    try {
        const updates = {
            [`users/${uid}`]: null,
            [`playerIds/${uid}`]: null,
            [`matchProofs/${uid}`]: null,
            [`staffTags/${uid}`]: null,
            [`fixedTags/${uid}`]: null,
            [`friendRequests/${uid}`]: null
        };
        const profile = (user && user.profile) || {};
        if (USERNAME_PATTERN.test(profile.username || '')) {
            const owner = (await get(ref(database, `usernames/${profile.username}`))).val();
            if (owner === uid) updates[`usernames/${profile.username}`] = null; // free the @name
        }
        if (user && FRIEND_CODE_PATTERN.test(user.friendCode || '')) {
            const owner = (await get(ref(database, `friendCodes/${user.friendCode}`))).val();
            if (owner === uid) updates[`friendCodes/${user.friendCode}`] = null;
        }
        // Take them off their friends' lists
        Object.keys((user && user.friends) || {}).forEach(friendUid => {
            updates[`users/${friendUid}/friends/${uid}`] = null;
        });
        // Cancel friend requests they sent
        const allRequests = (await get(ref(database, 'friendRequests'))).val() || {};
        Object.entries(allRequests).forEach(([recipientUid, senders]) => {
            if (senders && senders[uid]) updates[`friendRequests/${recipientUid}/${uid}`] = null;
        });

        await update(ref(database), updates);
        ui.adminFound.replaceChildren();
        showAdminMessage(`Removed ${label}.`, 'success');
    } catch (error) {
        showAdminMessage(`Could not remove ${label}: ${error.message}. Publish the database rules.`, 'error');
    }
}

async function adminFindPlayer(event) {
    event.preventDefault();
    if (!isAdmin()) return;
    ui.adminFound.replaceChildren();
    showAdminMessage('Looking up player...', 'info');
    try {
        const uid = await findPlayer(ui.adminFindInput.value);
        if (!uid) return showAdminMessage('No player found with that code or @name.', 'error');
        const [user, banned] = await Promise.all([
            get(ref(database, `users/${uid}`)),
            get(ref(database, `banned/${uid}`))
        ]);
        ui.adminFound.appendChild(makeAdminRow(uid, user.val(), banned.exists()));
        showAdminMessage('', '');
    } catch (error) {
        showAdminMessage(`Lookup failed: ${error.message}`, 'error');
    }
}

// Guests and account players search separate pools of random rooms
function randomRoomPrefix() {
    return signedInUser ? PUBLIC_ROOM_PREFIX : GUEST_ROOM_PREFIX;
}

function tryNextRandomRoom(slot) {
    clearJoinTimer();
    if (!randomMatchActive) return;
    showStatus('Searching for another random player...', 'info');
    closeNetwork();
    claimRandomRoom(slot + 1);
}

function clearJoinTimer() {
    if (joinTimer) clearTimeout(joinTimer);
    joinTimer = null;
}

// Tell someone we're already in a match so they search elsewhere
function rejectBusy(conn) {
    conn.on('open', () => {
        conn.send({ type: 'busy' });
        setTimeout(() => conn.close(), 500);
    });
}

function closeNetwork() {
    clearJoinTimer();
    const oldConnection = connection;
    const oldPeer = peer;
    connection = null;
    peer = null;
    if (oldConnection) oldConnection.close();
    if (oldPeer) oldPeer.destroy();
}

function send(msg) {
    if (connection && connection.open) connection.send(msg);
}

// Someone started connecting but never got through. PeerJS doesn't send 'close' for a
// connection that never opened, so without this the room would stay "busy" forever.
function dropFailedConnection(conn) {
    if (connection !== conn || match.phase !== 'idle') return;
    connection = null;
    conn.close();
    if (randomMatchActive) {
        if (isHost) showStatus('Waiting for a random player...', 'info');
        else tryNextRandomRoom(randomMatchSlot);
    } else if (isHost) {
        showStatus("A player couldn't connect. Still waiting for someone to join...", 'info');
    } else {
        closeNetwork();
        showStatus("Couldn't connect to that room. Please try again.", 'error');
    }
}

function handleConnection(conn) {
    connection = conn;
    resetPeerInfo();
    setTimeout(() => { if (!peerInfo.hello) dropFailedConnection(conn); }, HELLO_TIMEOUT);

    conn.on('open', () => {
        if (connection !== conn) return;
        showStatus('Connected! Getting ready...', 'success');
        conn.send({
            type: 'hello',
            name: myName,
            character: selectedCharacter || 'chicken',
            account: !!signedInUser,
            uid: signedInUser ? signedInUser.uid : null,
            avatar: isValidAvatar(myAvatar) ? myAvatar : ''
        });
    });

    conn.on('data', (data) => {
        if (connection !== conn || !data || typeof data !== 'object') return;
        if (data.type === 'busy') {
            if (randomMatchActive) tryNextRandomRoom(randomMatchSlot);
            else showStatus('That room is already in a match.', 'error');
            return;
        }
        handleNetworkData(data);
    });

    conn.on('close', () => {
        if (connection !== conn) return;
        connection = null;
        onOpponentDisconnected();
    });

    conn.on('error', (err) => {
        console.error('Connection error:', err);
        if (connection !== conn || match.phase !== 'idle') return;
        if (conn.open) showStatus('Connection failed', 'error');
        else dropFailedConnection(conn);
    });
}

/* =====================================================================
   Guests only play guests; players with accounts only play accounts.
   Saying "I have an account" isn't enough: we send a random code and the
   other player must write it to Firebase under their own account, which
   only that signed-in player can do. Then we read it back to check.
   ===================================================================== */

function resetPeerInfo() {
    if (peerInfo.proofTimer) clearTimeout(peerInfo.proofTimer);
    Object.assign(peerInfo, { hello: false, verified: false, uid: null, challenge: null, proofTimer: null });
}

function checkOpponentAccount(hello) {
    const theyHaveAccount = hello.account === true;
    const iHaveAccount = !!signedInUser;
    peerInfo.hello = true;

    if (theyHaveAccount !== iHaveAccount) {
        send({ type: 'wrongPool' });
        refuseOpponent(iHaveAccount
            ? 'That player is a guest. Players with accounts can only play other players with accounts.'
            : 'That player has an account. Guests can only play other guests.');
        return;
    }
    if (!iHaveAccount) {
        peerInfo.verified = true; // guest vs guest: nothing to prove
        maybeBeginMatch();
        return;
    }

    if (typeof hello.uid !== 'string' || !/^[A-Za-z0-9_-]{10,128}$/.test(hello.uid) || hello.uid === signedInUser.uid) {
        refuseOpponent("Couldn't confirm the other player's account.");
        return;
    }
    peerInfo.uid = hello.uid;
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    peerInfo.challenge = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    showStatus('Checking the other player\'s account...', 'info');
    send({ type: 'prove', challenge: peerInfo.challenge });
    const conn = connection;
    peerInfo.proofTimer = setTimeout(() => {
        if (connection === conn && !peerInfo.verified) refuseOpponent("Couldn't confirm the other player's account.");
    }, PROOF_TIMEOUT);
}

function randomChallenge() {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

async function proveMyAccount(challenge, conn = connection) {
    if (!signedInUser || typeof challenge !== 'string' || !/^[0-9a-f]{32}$/.test(challenge)) return;
    try {
        const proofRef = ref(database, `matchProofs/${signedInUser.uid}/${challenge}`);
        await set(proofRef, true);
        if (conn && conn.open) conn.send({ type: 'proved' });
        setTimeout(() => remove(proofRef).catch(() => {}), 60000); // tidy up
    } catch (error) {
        console.error('Could not prove account:', error);
        showStatus('Could not confirm your account. Publish the Firebase database rules, then try again.', 'error');
    }
}

async function confirmOpponentAccount() {
    if (!peerInfo.challenge || peerInfo.verified) return;
    const conn = connection;
    try {
        const proof = (await get(ref(database, `matchProofs/${peerInfo.uid}/${peerInfo.challenge}`))).val();
        if (connection !== conn) return;
        if (proof !== true) {
            refuseOpponent("Couldn't confirm the other player's account.");
            return;
        }
        peerInfo.verified = true;
        opponentUid = peerInfo.uid; // proven, so their tag can be trusted
        clearTimeout(peerInfo.proofTimer);
        maybeBeginMatch();
    } catch (error) {
        console.error('Could not check opponent account:', error);
        refuseOpponent("Couldn't confirm the other player's account.");
    }
}

function maybeBeginMatch() {
    if (!peerInfo.hello || !peerInfo.verified || match.phase !== 'idle') return;
    showStatus(`Matched with ${opponentName}!`, 'success');
    const conn = connection;
    setTimeout(() => {
        if (connection === conn && conn && conn.open && match.phase === 'idle') startMatch();
    }, 800);
}

function refuseOpponent(message) {
    resetPeerInfo();
    const conn = connection;
    connection = null; // so the close below doesn't show "Player disconnected"
    if (conn) setTimeout(() => conn.close(), 300);
    if (randomMatchActive) {
        // Random match: keep looking
        if (isHost) showStatus('Waiting for a random player...', 'info');
        else tryNextRandomRoom(randomMatchSlot);
        return;
    }
    showStatus(message, 'error');
}

function onOpponentDisconnected() {
    if (match.phase !== 'idle') {
        // Mid-match or on the results screen: show results with rematch disabled
        match.opponentLeft = true;
        if (match.phase !== 'matchOver') {
            match.phase = 'matchOver';
            match.phaseTime = performance.now();
        }
        showMatchOver();
        return;
    }
    if (randomMatchActive) {
        if (isHost) showStatus('Waiting for a random player...', 'info');
        else tryNextRandomRoom(randomMatchSlot);
        return;
    }
    showStatus('Player disconnected', 'error');
}

function handleNetworkData(data) {
    const opponent = them();

    switch (data.type) {
        case 'hello': {
            opponentName = cleanName(data.name) || 'Opponent';
            opponentUid = null;
            opponentAvatar = isValidAvatar(data.avatar) ? data.avatar : '';
            opponent.character = BIRDS[data.character] ? data.character : 'chicken';
            me().character = selectedCharacter || 'chicken';
            matchNo = 0;
            if (match.phase !== 'idle' || peerInfo.hello) break;
            checkOpponentAccount(data);
            break;
        }

        // Account check (see checkOpponentAccount)
        case 'prove':
            proveMyAccount(data.challenge);
            break;
        case 'proved':
            confirmOpponentAccount();
            break;
        case 'wrongPool':
            refuseOpponent(signedInUser
                ? 'That player is a guest. Players with accounts can only play other players with accounts.'
                : 'That room is for players with accounts. Guests can only play other guests.');
            break;

        case 'state': {
            if (match.phase === 'idle' || data.match !== matchNo || data.round !== match.round) break;
            const swingBefore = guard.swing;
            if (!acceptOpponentState(data)) break;
            opponent.x = data.x;
            opponent.y = data.y;
            opponent.vy = Number.isFinite(data.vy) ? data.vy : 0;
            opponent.facing = data.facing === -1 ? -1 : 1;
            opponent.attacking = !!data.attacking && data.tick - guard.swingTick <= ATTACK_TICKS + 1;
            opponent.blocking = !!data.blocking;
            if (opponent.blocking) guard.oppBlockedAt = performance.now();
            // Health is NOT taken from the opponent: both games count it from checked hits
            if (guard.swing !== swingBefore) {
                opponent.swing = guard.swing;
                spawnEgg(opponent, false, Math.max(0, data.tick - data.swingTick));
            }
            break;
        }

        case 'hit':
            handleIncomingHit(data);
            break;
        case 'hitResult':
            handleHitResult(data);
            break;

        // The host referees rounds, and the guest double-checks every call
        case 'roundEnd':
            if (!isHost) guestCheckRoundEnd(data);
            break;
        case 'roundStart':
            if (!isHost && match.phase === 'roundOver' && data.round === match.round + 1) {
                startRound(data.round);
            }
            break;

        case 'rematch':
            if (match.phase !== 'matchOver') break;
            match.rematchThem = true;
            updateRematchUi();
            maybeStartRematch();
            break;
        case 'matchStart':
            if (!isHost && match.phase === 'matchOver' && match.rematchMe && !match.endReason) startMatch();
            break;
        case 'cheatKick':
            endMatchEarly('kicked');
            break;
        case 'chat':
            if (match.phase !== 'idle' && !botMatch) receiveChat(opponentName, data.text, 'opponent');
            break;
    }
}

/* =====================================================================
   Match flow: best of 3, rematch, new opponent
   ===================================================================== */

function startMatch() {
    clearChat();
    // Matched with a random player: free the public slot so others can use it.
    // disconnect() keeps the connection we already have.
    if (randomMatchActive && isHost && peer) peer.disconnect();
    randomMatchActive = false;
    clearJoinTimer();

    match.score = { p1: 0, p2: 0 };
    match.rematchMe = false;
    match.rematchThem = false;
    match.opponentLeft = false;
    match.endReason = null;
    ui.matchOver.hidden = true;
    juice.resetStats();

    matchNo++;
    simTick = 0;
    fx = currentEventFx();
    stepAccumulator = 0;
    lastFrameTime = performance.now();
    guard.strikes = 0;
    guard.tickBase = null;
    guard.swing = 0;
    guard.swingTick = -9999;
    guard.hitSwings.clear();
    guard.swingLog.clear();
    // New match: attack counters start over on both sides
    [player1, player2].forEach(p => { p.swing = 0; p.swingTick = -9999; });

    ui.roomDisplay.textContent = roomCode === 'BOT' ? 'Practice vs bot'
        : roomCode === 'PUBLIC' ? 'Random match' : `Room ${roomCode}`;
    botState.nextThink = 0;
    botState.blockUntil = 0;
    botState.lastSwingSeen = 0;
    botState.plan = { dir: 0, jump: false, drop: false };
    showScreen('game');
    startRound(1);
    applyMyFx(); // admin's own effects (only in bot matches)

    startLoop();
}

function resetPlayer(player, x, facing) {
    // Attack counters carry over between rounds so old attacks can't be replayed
    const { character, keys, swing, swingTick, myFx } = player;
    Object.assign(player, makePlayer(x, facing), { character, keys, swing, swingTick, myFx });
}

function startRound(round) {
    match.round = round;
    match.phase = 'intro';
    match.phaseTime = performance.now();
    match.roundWinner = null;
    resetPlayer(player1, SPAWN.p1, 1);
    resetPlayer(player2, SPAWN.p2, -1);

    guard.last = { tick: null, x: isHost ? SPAWN.p2 : SPAWN.p1, y: FLOOR_Y - PLAYER_SIZE };
    guard.rise = 0;
    guard.pendingHits.clear();
    guard.myHistory = [];
    guard.oppBlockedAt = -Infinity;
    guard.koSeenAt = null;
    eggs = [];
    nests = [SPAWN.p1, SPAWN.p2];
    juice.clearJuice();
    updateHud();
}

// Host only: check for a K.O. and tell the guest what happened
function hostCheckRoundOver() {
    if (player1.health > 0 && player2.health > 0) return;
    const winner = player1.health <= 0 ? 'p2' : 'p1';
    send({ type: 'roundEnd', match: matchNo, round: match.round, winner });
    applyRoundEnd(winner);
}

// Guest only: the host says someone was K.O.'d. Only believe it if our own count agrees.
function guestCheckRoundEnd(msg) {
    if (msg.match !== matchNo || msg.round !== match.round) return;
    if (match.phase !== 'fight' && match.phase !== 'intro') return;
    if (msg.winner !== 'p1' && msg.winner !== 'p2') return;
    const loser = msg.winner === 'p1' ? player2 : player1;
    if (loser.health > 0) {
        flagCheat('host called a K.O. that did not happen');
        return;
    }
    applyRoundEnd(msg.winner);
}

// Each game works out the score itself instead of trusting numbers from the other
function applyRoundEnd(winner) {
    if (match.phase !== 'fight' && match.phase !== 'intro') return;
    match.score[winner] += 1;
    const matchOver = match.score[winner] >= ROUNDS_TO_WIN;
    match.roundWinner = winner;
    match.phase = matchOver ? 'matchOver' : 'roundOver';
    match.phaseTime = performance.now();
    updateHud();

    if (matchOver) {
        setTimeout(() => {
            if (match.phase === 'matchOver') showMatchOver();
        }, MATCH_OVER_DELAY);
    }
}

function showMatchOver() {
    const { p1, p2 } = match.score;
    const myScore = isHost ? p1 : p2;
    const theirScore = isHost ? p2 : p1;
    const finished = myScore >= ROUNDS_TO_WIN || theirScore >= ROUNDS_TO_WIN;

    let title;
    if (match.endReason) title = 'Match Stopped';
    else if (finished) title = myScore > theirScore ? 'You Win!' : 'You Lose!';
    else title = 'Opponent Left';

    ui.matchResult.textContent = title;
    ui.matchResult.classList.toggle('lose', !match.endReason && finished && myScore < theirScore);
    ui.matchScore.textContent = `${myName} ${myScore} - ${theirScore} ${opponentName}`;
    const st = juice.stats;
    ui.matchStats.textContent = st.thrown
        ? `Eggs thrown ${st.thrown} · Hits ${st.hits} (${Math.round(Math.min(1, st.hits / st.thrown) * 100)}%) · Damage dealt ${st.damage} · Damage taken ${st.taken}`
        : '';
    if (finished && !match.endReason) myScore > theirScore ? juice.sfx.win() : juice.sfx.lose();
    updateRematchUi();
    ui.matchOver.hidden = false;
}

function updateRematchUi() {
    let text = '';
    if (match.endReason === 'cheat') text = `${opponentName}'s game sent moves that aren't possible, so the match was stopped.`;
    else if (match.endReason === 'kicked') text = `${opponentName}'s game couldn't confirm your moves. A very laggy connection can cause this.`;
    else if (match.opponentLeft) text = `${opponentName} left the game.`;
    else if (match.rematchMe) text = `Waiting for ${opponentName}...`;
    else if (match.rematchThem) text = `${opponentName} wants a rematch!`;
    ui.rematchStatus.textContent = text;
    ui.rematchBtn.disabled = match.opponentLeft || match.rematchMe;
}

function requestRematch() {
    if (match.phase !== 'matchOver' || match.opponentLeft || match.rematchMe) return;
    match.rematchMe = true;
    if (botMatch) match.rematchThem = true; // the bot always wants a rematch
    send({ type: 'rematch' });
    updateRematchUi();
    maybeStartRematch();
}

// Host starts the rematch once both players asked for it
function maybeStartRematch() {
    if (isHost && match.phase === 'matchOver' && match.rematchMe && match.rematchThem && !match.opponentLeft) {
        send({ type: 'matchStart' });
        startMatch();
    }
}

function findNewOpponent() {
    if (botMatch) return leaveGame(); // back to the lobby to pick a bot or a person
    stopMatch();
    closeNetwork();
    showScreen('menu');
    randomMatch();
}

function leaveGame() {
    if (ffa.active) return leaveFFA();
    stopMatch();
    randomMatchActive = false;
    closeNetwork();
    resetLobbyUi();
    showScreen('menu');
}

function stopMatch() {
    botMatch = false;
    roomParty = false;
    player1.myFx = null;
    player2.myFx = null;
    setTimeout(() => { updateChatVisibility(); renderRoomPowers(); }, 0);
    match.phase = 'idle';
    match.endReason = null;
    ui.matchOver.hidden = true;
    isHost = false;
    roomCode = '';
    [player1, player2].forEach(p => Object.keys(p.keys).forEach(k => { p.keys[k] = false; }));
}

function resetLobbyUi() {
    ui.yourRoomCode.hidden = true;
    ui.yourRoomCode.textContent = '';
    ui.roomCode.value = '';
    showStatus('', '');
}

function updateHud() {
    const p1Name = nameOf('p1');
    const p2Name = nameOf('p2');
    setNameWithTag(ui.hudP1Name, p1Name, uidOf('p1'));
    setNameWithTag(ui.hudP2Name, p2Name, uidOf('p2'));
    ui.hudP1Avatar.src = avatarSrc(isHost ? myAvatar : opponentAvatar);
    ui.hudP2Avatar.src = avatarSrc(isHost ? opponentAvatar : myAvatar);
    ui.hudP1Name.classList.toggle('me', isHost);
    ui.hudP2Name.classList.toggle('me', !isHost);
    ui.hudRound.textContent = `Round ${match.round}`;
    refreshFxLabel();
    renderPips(ui.hudP1Pips, match.score.p1);
    renderPips(ui.hudP2Pips, match.score.p2);
}

// Sound button in the game's top bar
function setupJuiceButtons() {
    ui.sfxBtn.addEventListener('click', () => { juice.toggleSound(); refreshJuiceButtons(); ui.sfxBtn.blur(); });
    refreshJuiceButtons();
}

function refreshJuiceButtons() {
    ui.sfxBtn.textContent = juice.settings.sound ? 'Sound: On' : 'Sound: Off';
    ui.sfxBtn.setAttribute('aria-pressed', juice.settings.sound);
}

function renderPips(el, wins) {
    el.innerHTML = '';
    for (let i = 0; i < ROUNDS_TO_WIN; i++) {
        const pip = document.createElement('span');
        pip.className = 'pip' + (i < wins ? ' won' : '');
        el.appendChild(pip);
    }
}

/* =====================================================================
   Controls
   ===================================================================== */

const isTyping = (e) => e.target instanceof HTMLInputElement;

function setupControls() {
    const moveKeys = { w: 'w', a: 'a', s: 's', d: 'd' };

    window.addEventListener('keydown', (e) => {
        if (isTyping(e)) return;
        const key = e.key.toLowerCase();

        if (key === 'l' && !e.repeat) {
            if (ui.mainMusic.paused) ui.mainMusic.play().catch(() => {});
            else ui.mainMusic.pause();
            return;
        }
        if (key === 'n' && !e.repeat) {
            juice.toggleSound();
            refreshJuiceButtons();
            return;
        }

        if (match.phase === 'idle') return;
        if (moveKeys[key]) controlled().keys[key] = true;
        if (key === 'j' && !e.repeat) tryAttack(controlled());
        if (key === 'k') controlled().blocking = true;
    });

    window.addEventListener('keyup', (e) => {
        const key = e.key.toLowerCase();
        if (moveKeys[key]) controlled().keys[key] = false;
        if (key === 'k') controlled().blocking = false;
    });

    // Don't get stuck walking if the window loses focus
    window.addEventListener('blur', () => {
        const p = controlled();
        Object.keys(p.keys).forEach(k => { p.keys[k] = false; });
        p.blocking = false;
    });
}

// Left click = attack, right click (held) = block
function setupMouseCombat() {
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    canvas.addEventListener('mousedown', (e) => {
        if (e.button === 0) tryAttack(controlled());
        else if (e.button === 2) controlled().blocking = true;
    });

    window.addEventListener('mouseup', (e) => {
        if (e.button === 2) controlled().blocking = false;
    });
}

function setupTouchControls() {
    const bindHold = (button, onDown, onUp) => {
        const down = (e) => { e.preventDefault(); button.classList.add('pressed'); onDown(); };
        const up = (e) => { e.preventDefault(); button.classList.remove('pressed'); onUp(); };
        button.addEventListener('touchstart', down, { passive: false });
        button.addEventListener('touchend', up, { passive: false });
        button.addEventListener('touchcancel', up, { passive: false });
        button.addEventListener('mousedown', down);
        button.addEventListener('mouseup', up);
        button.addEventListener('mouseleave', up);
        button.addEventListener('contextmenu', (e) => e.preventDefault());
    };

    document.querySelectorAll('.control-btn[data-key]').forEach(button => {
        const key = button.dataset.key;
        bindHold(button, () => { controlled().keys[key] = true; }, () => { controlled().keys[key] = false; });
    });

    bindHold(document.getElementById('attack-btn'), () => tryAttack(controlled()), () => {});
    bindHold(document.getElementById('block-btn'),
        () => { controlled().blocking = true; },
        () => { controlled().blocking = false; });
}

/* =====================================================================
   Gameplay
   ===================================================================== */

function tryAttack(player) {
    if (match.phase !== 'fight') return;
    if (player.attacking || simTick < player.attackReadyTick) return;

    player.attacking = true;
    player.swing += 1;
    player.swingTick = simTick;
    player.attackEndTick = simTick + ATTACK_TICKS;
    player.attackReadyTick = simTick + Math.round(COOLDOWN_TICKS * fxOf(player).cooldown);
    // Every attack throws an egg. In FFA only the host runs the eggs (joiners just draw them).
    if (!ffa.active || ffa.isHost) spawnEgg(player, true);
}

// live: this game decides if the egg hits. Eggs we only see (the opponent's) aren't live.
// ahead: steps the egg has already flown (it was thrown a moment before we heard about it)
function spawnEgg(owner, live, ahead = 0) {
    const dir = owner.facing === -1 ? -1 : 1;
    const egg = {
        owner,
        swing: owner.swing,
        dir,
        x: dir === 1 ? owner.x + PLAYER_SIZE - EGG_SIZE / 2 : owner.x - EGG_SIZE / 2,
        y: owner.y + PLAYER_SIZE * 0.35,
        traveled: 0,
        live
    };
    eggs.push(egg);
    for (let i = 0; i < Math.min(ahead, EGG_LIFE_TICKS); i++) moveEgg(egg);
}

function moveEgg(egg) {
    egg.x += egg.dir * EGG_SPEED;
    egg.traveled += EGG_SPEED;
}

function eggTouches(egg, bird) {
    return egg.x < bird.x + PLAYER_SIZE && egg.x + EGG_SIZE > bird.x &&
           egg.y < bird.y + PLAYER_SIZE && egg.y + EGG_SIZE > bird.y;
}

// Move every egg one step. onHit(egg, bird) runs when a live egg hits a bird.
function stepEggs(birds, onHit) {
    eggs = eggs.filter(egg => {
        moveEgg(egg);
        if (egg.traveled > EGG_RANGE || egg.x < -EGG_SIZE || egg.x > CANVAS_WIDTH) return false;
        const target = birds.find(b => b !== egg.owner && b.alive !== false && eggTouches(egg, b));
        if (!target) return true;
        if (egg.live) onHit(egg, target);
        return false; // splat
    });
}

function overlaps(a, b) {
    return a.x < b.x + PLAYER_SIZE && a.x + PLAYER_SIZE > b.x &&
           a.y < b.y + PLAYER_SIZE && a.y + PLAYER_SIZE > b.y;
}

function clampX(player) {
    player.x = Math.max(0, Math.min(CANVAS_WIDTH - PLAYER_SIZE, player.x));
}

function updatePlayer(player, opponent, frozen) {
    const keys = frozen ? { w: false, a: false, s: false, d: false } : player.keys;

    // --- Walking ---
    const dir = (keys.d ? 1 : 0) - (keys.a ? 1 : 0);
    const pfx = fxOf(player);
    player.vx = dir * MOVE_SPEED * pfx.speed;
    // Walking right shows the image normally, walking left flips it
    if (dir !== 0) player.facing = dir;

    player.x += player.vx;
    clampX(player);

    // Bump into the other bird sideways
    if (overlaps(player, opponent)) {
        player.x = player.x < opponent.x ? opponent.x - PLAYER_SIZE : opponent.x + PLAYER_SIZE;
        clampX(player);
    }

    // --- Jumping ---
    if (keys.w && player.onGround) {
        player.vy = -JUMP_FORCE;
        player.onGround = false;
    }

    // --- Gravity: always pulling down, only ground stops it ---
    player.vy = Math.min(player.vy + GRAVITY * pfx.gravity, MAX_FALL_SPEED);
    const prevY = player.y;
    const prevBottom = prevY + PLAYER_SIZE;
    player.y += player.vy;
    const bottom = player.y + PLAYER_SIZE;
    player.onGround = false;

    if (player.vy >= 0) {
        // Land on a platform we were above last frame
        for (const p of PLATFORMS) {
            if (!p.floor && keys.s) continue; // hold S to drop through
            const overX = player.x + PLAYER_SIZE > p.x && player.x < p.x + p.w;
            if (overX && prevBottom <= p.y + 0.01 && bottom >= p.y) {
                player.y = p.y - PLAYER_SIZE;
                player.vy = 0;
                player.onGround = true;
                break;
            }
        }

        // Land on the other bird's head
        if (!player.onGround && overlaps(player, opponent) && prevBottom <= opponent.y + 0.01) {
            player.y = opponent.y - PLAYER_SIZE;
            player.vy = 0;
            player.onGround = true;
        }
    } else if (overlaps(player, opponent) && prevY >= opponent.y + PLAYER_SIZE - 0.01) {
        // Bonk head on the bird above
        player.y = opponent.y + PLAYER_SIZE;
        player.vy = 0;
    }

    // Still stuck inside the other bird (e.g. they landed on us): push out sideways
    if (overlaps(player, opponent)) {
        player.x = player.x < opponent.x ? opponent.x - PLAYER_SIZE : opponent.x + PLAYER_SIZE;
        clampX(player);
    }

    if (player.y < 0) {
        player.y = 0;
        player.vy = Math.max(0, player.vy);
    }

    // Fell out of the world somehow: respawn on the floor
    if (player.y > CANVAS_HEIGHT) {
        player.x = player === player1 ? SPAWN.p1 : SPAWN.p2;
        player.y = FLOOR_Y - PLAYER_SIZE;
        player.vy = 0;
    }

    if (player.attacking && simTick >= player.attackEndTick) {
        player.attacking = false;
    }
}

function sendState(player) {
    send({
        type: 'state',
        match: matchNo,
        round: match.round,
        tick: simTick,
        x: player.x,
        y: player.y,
        vy: player.vy,
        facing: player.facing,
        attacking: player.attacking,
        blocking: player.blocking,
        swing: player.swing,
        swingTick: player.swingTick
    });
}

/* =====================================================================
   Anti-cheat: check everything the other game tells us
   ===================================================================== */

function addStrikes(count, reason) {
    if (match.phase === 'idle' || match.endReason) return;
    guard.strikes += count;
    console.warn(`Anti-cheat: ${reason} (+${count}, total ${guard.strikes}/${STRIKE_LIMIT})`);
    if (guard.strikes >= STRIKE_LIMIT) flagCheat(reason);
}

function flagCheat(reason) {
    if (match.phase === 'idle' || match.endReason) return;
    console.warn('Anti-cheat stopped the match:', reason);
    send({ type: 'cheatKick' });
    endMatchEarly('cheat');
    const conn = connection;
    setTimeout(() => { if (conn) conn.close(); }, 400);
}

function endMatchEarly(reason) {
    if (match.phase === 'idle' || match.endReason) return;
    match.endReason = reason;
    match.opponentLeft = true; // no rematch
    match.roundWinner = null;
    match.phase = 'matchOver';
    match.phaseTime = performance.now();
    showMatchOver();
}

// Is a bird at (x, y) standing on, or just above, something it could have jumped from?
function isNearGround(x, y) {
    const bottom = y + PLAYER_SIZE;
    const surfaces = PLATFORMS.map(p => ({ x: p.x, w: p.w, top: p.y }));
    const mine = me();
    surfaces.push({ x: mine.x, w: PLAYER_SIZE, top: mine.y }); // the other bird's head
    return surfaces.some(s =>
        x + PLAYER_SIZE > s.x - 4 && x < s.x + s.w + 4 &&
        bottom <= s.top + 2 && bottom >= s.top - 32);
}

// Returns true if this position update is possible. Rejected updates are ignored.
function acceptOpponentState(d) {
    if (![d.tick, d.x, d.y, d.swing, d.swingTick].every(Number.isFinite)) {
        addStrikes(2, 'garbled position data');
        return false;
    }
    if (d.x < -1 || d.x > CANVAS_WIDTH - PLAYER_SIZE + 1 || d.y < -1 || d.y > CANVAS_HEIGHT + 1) {
        addStrikes(3, 'position outside the arena');
        return false;
    }

    // Speed hack: their step counter can't run faster than real time
    const now = performance.now();
    if (guard.tickBase === null) {
        guard.tickBase = d.tick;
        guard.recvBase = now;
    }
    if (d.tick - guard.tickBase > (now - guard.recvBase) / STEP_MS + 60) {
        addStrikes(4, 'game clock running too fast');
        return false;
    }

    const last = guard.last;
    if (last.tick !== null && d.tick < last.tick) return false; // out of date
    const steps = last.tick === null ? 30 : Math.max(1, d.tick - last.tick);

    // Moving faster than walking/jumping/falling allows (with room for bumping into us)
    const dx = Math.abs(d.x - last.x);
    const dy = d.y - last.y;
    const loose = looseFx();
    if (dx > MOVE_SPEED * loose.speed * steps + PLAYER_SIZE + 2 ||
        -dy > JUMP_FORCE * steps + 4 ||
        dy > MAX_FALL_SPEED * steps + PLAYER_SIZE + 2) {
        addStrikes(3, 'moved too far too fast');
        return false;
    }

    // Flying: you can't keep going up without landing on something first
    let rise = guard.rise;
    if (isNearGround(d.x, d.y)) rise = 0;
    else if (dy < 0) rise -= dy;
    if (rise > maxJumpRise(loose.gravity)) {
        addStrikes(3, 'flew higher than a jump can go');
        return false;
    }

    // Attack speed: a new attack has to wait for the cooldown
    let swingTick = guard.swingTick;
    if (d.swing !== guard.swing) {
        const startedInGap = d.swingTick <= d.tick && (last.tick === null || d.swingTick >= last.tick - 1);
        if (d.swing !== guard.swing + 1 || !startedInGap ||
            d.swingTick - guard.swingTick < Math.round(COOLDOWN_TICKS * loose.cooldown) - 1) {
            addStrikes(3, 'attacked faster than the cooldown allows');
            return false;
        }
        swingTick = d.swingTick;
    } else if (d.swingTick !== guard.swingTick) {
        addStrikes(2, 'rewrote an old attack');
        return false;
    }

    if (d.swing !== guard.swing) {
        guard.swingLog.set(d.swing, { tick: swingTick, x: d.x, y: d.y, facing: d.facing === -1 ? -1 : 1 });
        for (const swing of guard.swingLog.keys()) {
            if (swing < d.swing - 6) guard.swingLog.delete(swing);
        }
    }
    guard.swing = d.swing;
    guard.swingTick = swingTick;
    guard.rise = rise;
    guard.last = { tick: d.tick, x: d.x, y: d.y };
    return true;
}

// The opponent says they hit us. Check it, take the damage and tell them how much.
function handleIncomingHit(d) {
    if (d.match !== matchNo || d.round !== match.round) return;
    const reply = (damage, reason) => send({
        type: 'hitResult', match: matchNo, round: match.round, swing: d.swing, damage, reason
    });
    const mine = me();

    // The host's "Fight!" can start a moment before ours, so allow a little early
    const fighting = match.phase === 'fight' ||
        (match.phase === 'intro' && performance.now() - match.phaseTime > ROUND_INTRO_TIME - 500);
    if (!fighting || mine.health <= 0) return reply(0, 'notFighting');

    checkEggHit(d, reply, mine);
}

// The opponent says their egg hit us. The egg flies straight from where they threw it,
// so we must have been in its path (at roughly its height) while it was in the air.
function checkEggHit(d, reply, mine) {
    const thrown = guard.swingLog.get(d.swing);
    if (!thrown || guard.hitSwings.has(d.swing)) {
        addStrikes(2, 'hit with an egg that was not thrown');
        return reply(0, 'badSwing');
    }
    if (guard.last.tick - thrown.tick > EGG_LIFE_TICKS + 30) {
        addStrikes(2, 'egg hit after it should have broken');
        return reply(0, 'tooLate');
    }
    const eggY = thrown.y + PLAYER_SIZE * 0.35;
    const inPath = guard.myHistory.some(p => {
        const ahead = (p.x - thrown.x) * thrown.facing;
        return ahead >= -PLAYER_SIZE - 12 && ahead <= EGG_RANGE + PLAYER_SIZE + 12 &&
               eggY + EGG_SIZE > p.y - 12 && eggY < p.y + PLAYER_SIZE + 12;
    });
    if (!inPath) {
        addStrikes(2, 'egg hit from out of its path');
        return reply(0, 'outOfRange');
    }
    guard.hitSwings.add(d.swing);
    eggs = eggs.filter(egg => !(egg.owner === them() && egg.swing === d.swing));
    const damage = hitDamage(mine.blocking);
    mine.health = Math.max(0, mine.health - damage);
    reply(damage, 'ok');
}

// The opponent answered one of our hits
function handleHitResult(d) {
    if (d.match !== matchNo || d.round !== match.round) return;
    if (!guard.pendingHits.has(d.swing)) return;
    guard.pendingHits.delete(d.swing);

    // Damage they could legitimately take (events can double it)
    const multipliers = looseFx().damages;
    const fullDamage = multipliers.map(m => Math.round(ATTACK_DAMAGE * m));
    const blockedDamage = multipliers.map(m => Math.round(ATTACK_DAMAGE * m * BLOCK_DAMAGE_MULTIPLIER));
    if (d.damage === 0) {
        if (match.phase === 'fight') addStrikes(d.reason === 'notFighting' ? 1 : 2, 'refused a hit');
        return;
    }
    if (blockedDamage.includes(d.damage) && !fullDamage.includes(d.damage)) {
        // They say they blocked: we must have seen their shield recently
        if (performance.now() - guard.oppBlockedAt > 600) addStrikes(2, 'claimed a block without blocking');
    } else if (!fullDamage.includes(d.damage)) {
        addStrikes(4, 'took the wrong amount of damage');
        return;
    }
    const opponent = them();
    opponent.health = Math.max(0, opponent.health - d.damage);
}

// Runs every step during a match
function runCheatChecks(now) {
    if (simTick % STRIKE_DECAY_TICKS === 0 && guard.strikes > 0) guard.strikes -= 1;

    // Hits they never answered (ignoring damage = god mode)
    for (const [swing, sentAt] of guard.pendingHits) {
        if (now - sentAt > HIT_REPLY_TIMEOUT) {
            guard.pendingHits.delete(swing);
            addStrikes(3, 'ignored a hit');
        }
    }

    // Guest: our count says someone is K.O.'d, but the host never called it
    if (!isHost && match.phase === 'fight' && (player1.health <= 0 || player2.health <= 0)) {
        if (guard.koSeenAt === null) guard.koSeenAt = now;
        else if (now - guard.koSeenAt > ROUND_END_TIMEOUT) flagCheat('host ignored a K.O.');
    }
}

function updateMatchPhase(now) {
    const elapsed = now - match.phaseTime;

    if (match.phase === 'intro' && elapsed >= ROUND_INTRO_TIME) {
        match.phase = 'fight';
        match.phaseTime = now;
    } else if (match.phase === 'fight' && isHost) {
        hostCheckRoundOver();
    } else if (match.phase === 'roundOver' && isHost && elapsed >= ROUND_END_DELAY) {
        const next = match.round + 1;
        send({ type: 'roundStart', round: next });
        startRound(next);
    }
}

function startLoop() {
    startBackgroundClock();
    if (loopRunning) return;
    loopRunning = true;
    requestAnimationFrame(gameLoop);
}

function gameLoop() {
    if (match.phase === 'idle') {
        loopRunning = false;
        return;
    }

    const now = performance.now();
    lastDrawTime = now;
    runSteps(now);

    if (ffa.active) drawFFA(now);
    else draw(now);
    requestAnimationFrame(gameLoop);
}

// Browsers stop drawing hidden tabs. The match has to keep going anyway, or the other
// players freeze (and the anti-cheat thinks we're ignoring them). Normal timers slow down
// in hidden tabs too, but a worker's timer doesn't.
function startBackgroundClock() {
    if (backgroundClock) return;
    try {
        const url = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 33);'], { type: 'text/javascript' }));
        const worker = new Worker(url);
        worker.onmessage = backgroundTick;
        backgroundClock = () => { worker.terminate(); URL.revokeObjectURL(url); };
    } catch (e) {
        const timer = setInterval(backgroundTick, 33); // no workers: better than nothing
        backgroundClock = () => clearInterval(timer);
    }
}

function backgroundTick() {
    if (match.phase === 'idle') {
        if (backgroundClock) backgroundClock();
        backgroundClock = null;
        return;
    }
    if (botMatch) return; // nobody is waiting for us, so practice matches pause
    const now = performance.now();
    if (now - lastDrawTime > 150) runSteps(now); // only while gameLoop isn't being called
}

function runSteps(now) {
    stepAccumulator += now - lastFrameTime;
    lastFrameTime = now;

    let steps = 0;
    while (stepAccumulator >= STEP_MS && steps < MAX_STEPS_PER_FRAME) {
        if (ffa.active) ffaStep(now);
        else step(now);
        stepAccumulator -= STEP_MS;
        steps++;
    }
    if (steps === MAX_STEPS_PER_FRAME) stepAccumulator = 0; // tab was asleep: don't fast-forward
}

function step(now) {
    simTick++;
    updateMatchPhase(now);
    if (match.phase === 'idle') return;

    const mine = me();
    const opponent = them();
    const frozen = match.phase !== 'fight';
    if (frozen) mine.attacking = false;
    updatePlayer(mine, opponent, frozen);

    if (botMatch) {
        if (frozen) {
            opponent.attacking = false;
            opponent.blocking = false;
        } else {
            botThink(opponent, mine);
        }
        updatePlayer(opponent, mine, frozen);
    }

    guard.myHistory.push({ x: mine.x, y: mine.y });
    if (guard.myHistory.length > HISTORY_TICKS) guard.myHistory.shift();

    stepEggs([player1, player2], (egg, target) => {
        if (match.phase !== 'fight' || target.health <= 0) return;
        if (botMatch) {
            target.health = Math.max(0, target.health - hitDamage(target.blocking, egg.owner));
            return;
        }
        // Our egg hit them: same as a peck, the other game checks it and takes the damage
        sendState(mine);
        send({ type: 'hit', match: matchNo, round: match.round, swing: egg.swing });
        guard.pendingHits.set(egg.swing, performance.now());
    });

    if (simTick % STATE_SEND_EVERY === 0) sendState(mine);
    runCheatChecks(now);
}

/* =====================================================================
   Admin Abuse events
   ===================================================================== */

// attacker: whose egg it was (an admin's own Double Damage counts)
function hitDamage(blocking, attacker = null) {
    const damage = attacker ? fxOf(attacker).damage : fx.damage;
    return Math.round(ATTACK_DAMAGE * damage * (blocking ? BLOCK_DAMAGE_MULTIPLIER : 1));
}

// The effects one bird plays with: the match's effects plus an admin's own
function fxOf(player) {
    const own = player && player.myFx;
    if (!own) return fx;
    return {
        gravity: fx.gravity * own.gravity,
        speed: fx.speed * own.speed,
        damage: fx.damage * own.damage,
        cooldown: fx.cooldown * own.cooldown,
        party: fx.party
    };
}

// Admin's own effects only work where nobody else's game checks our moves:
// practice bot matches and FFA rooms we run ourselves.
function canUseMyFx() {
    return isAdmin() && ((botMatch && !ffa.active) || (ffa.active && ffa.isHost));
}

function applyMyFx() {
    [player1, player2, ...ffa.players].forEach(p => { p.myFx = null; });
    if (canUseMyFx() && MY_FX_KEYS.some(key => myEffects[key])) {
        const bird = ffa.active ? ffaPlayer('host') : me();
        if (bird) bird.myFx = fxFrom(myEffects);
    }
    refreshFxLabel();
}

function setupMyEffects() {
    try {
        const saved = JSON.parse(localStorage.getItem(MY_FX_KEY) || '{}');
        MY_FX_KEYS.forEach(key => { if (saved[key] === true) myEffects[key] = true; });
    } catch (e) { /* nothing saved */ }
    document.querySelectorAll('[data-my-effect]').forEach(box => {
        box.checked = !!myEffects[box.dataset.myEffect];
        box.addEventListener('change', () => {
            if (!isAdmin()) return;
            myEffects[box.dataset.myEffect] = box.checked;
            try { localStorage.setItem(MY_FX_KEY, JSON.stringify(myEffects)); } catch (e) { /* storage blocked */ }
            applyMyFx();
            const on = MY_FX_KEYS.filter(key => myEffects[key]).map(key => EFFECTS[key].label);
            showAdminMessage(!on.length ? 'Your effects are off.'
                : canUseMyFx() ? `Your effects are on: ${on.join(', ')}`
                : `Saved: ${on.join(', ')}. They turn on in bot matches and FFA rooms you run.`, 'success');
        });
    });
    document.getElementById('room-party-btn').addEventListener('click', toggleRoomParty);
}

// Party Mode for just the room we're in (no Admin Abuse event needed)
function toggleRoomParty() {
    if (!isAdmin()) return;
    const inBot = botMatch && !ffa.active && match.phase !== 'idle';
    if (!inBot && !(ffa.active && ffa.isHost)) return;
    roomParty = !roomParty;
    if (ffa.active) {
        ffa.party = fx.party || roomParty;
        ffaBroadcastState(performance.now()); // everyone in the room sees it right away
    }
    refreshFxLabel();
    renderRoomPowers();
}

function roomPartyOn() {
    if (ffa.active) return ffa.party;
    return fx.party || (botMatch && roomParty);
}

function refreshFxLabel() {
    if (!ui.hudFx) return;
    const room = ffa.active ? { ...(ffa.isHost ? fx : NO_FX), party: ffa.party } : { ...fx, party: roomPartyOn() };
    const parts = [fxLabel(room)];
    const mine = ffa.active ? (ffa.isHost ? ffaPlayer('host') : null) : me();
    if (mine && mine.myFx) parts.push(`You: ${fxLabel({ ...mine.myFx, party: false }, false)}`);
    ui.hudFx.textContent = parts.filter(Boolean).join(' · ');
}

function maxJumpRise(gravityScale) {
    return (JUMP_FORCE * JUMP_FORCE) / (2 * GRAVITY * gravityScale) + 20;
}

function fxFrom(effects) {
    const result = { ...NO_FX };
    Object.keys(effects || {}).forEach(key => {
        const effect = EFFECTS[key];
        if (!effects[key] || !effect) return;
        if (effect.gravity) result.gravity *= effect.gravity;
        if (effect.speed) result.speed *= effect.speed;
        if (effect.damage) result.damage *= effect.damage;
        if (effect.cooldown) result.cooldown *= effect.cooldown;
        if (effect.party) result.party = true;
    });
    return result;
}

function fxLabel(f, withTitle = true) {
    const names = [];
    if (f.gravity !== 1) names.push(EFFECTS.lowGravity.label);
    if (f.speed !== 1) names.push(EFFECTS.superSpeed.label);
    if (f.damage !== 1) names.push(EFFECTS.doubleDamage.label);
    if (f.cooldown !== 1) names.push(EFFECTS.fastAttacks.label);
    const parts = [];
    if (names.length) parts.push(withTitle ? `Admin Abuse: ${names.join(', ')}` : names.join(', '));
    if (f.party) parts.push(EFFECTS.partyMode.label);
    return parts.join(' · ');
}

function eventLive(now = Date.now(), earlyMs = 0, lateMs = 0) {
    return !!abuseEvent && now >= abuseEvent.startsAt - earlyMs && now < abuseEvent.endsAt + lateMs;
}

function currentEventFx() {
    return eventLive() ? fxFrom(abuseEvent.effects) : { ...NO_FX };
}

// What an opponent could legitimately be playing with right now. Their match may have
// started a bit before or after ours (or before the event ended), so allow for that.
function looseFx() {
    const e = eventLive(Date.now(), 2 * 60000, 20 * 60000) ? fxFrom(abuseEvent.effects) : NO_FX;
    return {
        speed: Math.max(fx.speed, e.speed),
        gravity: Math.min(fx.gravity, e.gravity),
        cooldown: Math.min(fx.cooldown, e.cooldown),
        damages: [...new Set([1, fx.damage, e.damage])]
    };
}

// Events come from the database; double-check their shape anyway
function parseEvent(value) {
    if (!value || typeof value !== 'object') return null;
    const { startsAt, endsAt, effects } = value;
    if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt) || endsAt <= startsAt) return null;
    const cleanEffects = {};
    Object.keys(effects || {}).forEach(key => { if (EFFECTS[key] && effects[key] === true) cleanEffects[key] = true; });
    if (!Object.keys(cleanEffects).length) return null;
    return {
        startsAt, endsAt, effects: cleanEffects,
        message: typeof value.message === 'string' ? value.message.slice(0, 80) : '',
        by: value.by === 'Owner' || value.by === 'CoOwner' ? value.by : ''
    };
}

function formatCountdown(ms) {
    const total = Math.max(0, Math.round(ms / 1000));
    const d = Math.floor(total / 86400);
    const h = Math.floor((total % 86400) / 3600);
    const m = Math.floor((total % 3600) / 60);
    const sec = total % 60;
    if (d) return `${d}d ${h}h`;
    if (h) return `${h}h ${m}m`;
    return `${m}m ${String(sec).padStart(2, '0')}s`;
}

function effectNames(effects) {
    return Object.keys(effects).map(key => EFFECTS[key].label).join(', ');
}

function setupEvents() {
    // Everyone (even guests) can see the event
    onValue(ref(database, 'events/adminAbuse'), (snapshot) => {
        abuseEvent = parseEvent(snapshot.val());
        renderEventBanner();
        renderAbuseAdmin();
    }, (error) => console.error('Could not load events:', error));
    setInterval(renderEventBanner, 1000);
}

function renderEventBanner() {
    const banner = ui.eventBanner;
    if (!banner) return;
    const now = Date.now();
    if (!abuseEvent || now >= abuseEvent.endsAt || currentScreen() === 'game') {
        banner.hidden = true;
        return;
    }
    const live = now >= abuseEvent.startsAt;
    const title = document.createElement('strong');
    title.textContent = live
        ? `ADMIN ABUSE LIVE · ends in ${formatCountdown(abuseEvent.endsAt - now)}`
        : `Admin Abuse in ${formatCountdown(abuseEvent.startsAt - now)}`;
    const details = document.createElement('span');
    details.textContent = effectNames(abuseEvent.effects) +
        (live ? ' · start a match now to get them!' : '');
    const parts = [title, details];
    if (abuseEvent.message) {
        const message = document.createElement('em');
        message.textContent = `"${abuseEvent.message}"${abuseEvent.by ? ` - ${abuseEvent.by}` : ''}`;
        parts.push(message);
    }
    banner.replaceChildren(...parts);
    banner.dataset.live = live ? 'yes' : 'no';
    banner.hidden = false;
}

function toLocalInputValue(ms) {
    const d = new Date(ms);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function setupAbuseAdmin() {
    ui.abuseStart.value = toLocalInputValue(Date.now() + 10 * 60000);
    document.getElementById('abuse-schedule-btn').addEventListener('click', () => scheduleAbuse(false));
    document.getElementById('abuse-now-btn').addEventListener('click', () => scheduleAbuse(true));
    document.getElementById('abuse-cancel-btn').addEventListener('click', async () => {
        if (!isAdmin() || !abuseEvent) return;
        if (!confirm('Cancel the Admin Abuse event?')) return;
        try {
            await set(ref(database, 'events/adminAbuse'), null);
            showAdminMessage('Event cancelled.', 'success');
        } catch (error) {
            showAdminMessage(`Could not cancel: ${error.message}`, 'error');
        }
    });
}

async function scheduleAbuse(startNow) {
    if (!isAdmin()) return;
    const effects = {};
    document.querySelectorAll('[data-effect]').forEach(box => { if (box.checked) effects[box.dataset.effect] = true; });
    if (!Object.keys(effects).length) return showAdminMessage('Pick at least one effect.', 'error');

    const now = Date.now();
    const startsAt = startNow ? now : new Date(ui.abuseStart.value).getTime();
    if (!Number.isFinite(startsAt)) return showAdminMessage('Pick a start time.', 'error');
    if (!startNow && startsAt < now - 60000) return showAdminMessage('That time has already passed.', 'error');
    if (startsAt > now + 30 * 86400000) return showAdminMessage('Pick a time within the next 30 days.', 'error');
    const minutes = Number(ui.abuseLength.value);
    if (!EVENT_LENGTHS.includes(minutes)) return showAdminMessage('Pick a length.', 'error');

    const event = {
        startsAt,
        endsAt: startsAt + minutes * 60000,
        effects,
        message: ui.abuseMessage.value.replace(/\s+/g, ' ').trim().slice(0, 80),
        by: staffRole()
    };
    if (abuseEvent && now < abuseEvent.endsAt && !confirm('This replaces the event that is already scheduled. Continue?')) return;
    try {
        await set(ref(database, 'events/adminAbuse'), event);
        showAdminMessage(startNow ? 'Admin Abuse started!' : 'Admin Abuse scheduled!', 'success');
    } catch (error) {
        showAdminMessage(`Could not schedule: ${error.message}. Publish the database rules.`, 'error');
    }
}

function renderAbuseAdmin() {
    if (!ui.abuseCurrent) return;
    const now = Date.now();
    if (!abuseEvent || now >= abuseEvent.endsAt) {
        ui.abuseCurrent.textContent = 'No event scheduled.';
        return;
    }
    const when = now >= abuseEvent.startsAt
        ? `LIVE until ${new Date(abuseEvent.endsAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
        : `${new Date(abuseEvent.startsAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })} for ${Math.round((abuseEvent.endsAt - abuseEvent.startsAt) / 60000)} min`;
    ui.abuseCurrent.textContent = `${effectNames(abuseEvent.effects)} · ${when}`;
}

/* =====================================================================
   Practice bots
   ===================================================================== */

function startBotMatch() {
    newLobbyAction();
    randomMatchActive = false;
    closeNetwork();
    resetLobbyUi();
    stopMatch();

    const level = BOT_LEVELS[ui.botLevel.value] ? ui.botLevel.value : 'normal';
    const birds = Object.keys(BIRDS);
    botMatch = true;
    isHost = true;        // we run the whole match ourselves
    roomCode = 'BOT';
    botState.level = level;
    opponentName = `${BOT_LEVELS[level].label} Bot`;
    opponentAvatar = '';
    opponentUid = null;
    matchNo = 0;
    player1.character = selectedCharacter || 'chicken';
    player2.character = birds[Math.floor(Math.random() * birds.length)];
    startMatch();
    ui.mainMusic.play().catch(() => {});
}

// The bot "presses keys" like a player would
function botThink(bot, target, ai = botState) {
    const level = BOT_LEVELS[ai.level];
    const plan = ai.plan;
    const dx = target.x - bot.x;
    const dy = target.y - bot.y;

    // Make a new plan every so often (slower bots think less often)
    if (simTick >= ai.nextThink) {
        ai.nextThink = simTick + level.thinkTicks + Math.floor(Math.random() * level.thinkTicks);
        plan.dir = Math.abs(dx) > 220 ? Math.sign(dx) : 0; // keep some distance and throw eggs
        if (Math.random() < level.wander) plan.dir = Math.floor(Math.random() * 3) - 1;
        plan.jump = (dy < -40 && Math.abs(dx) < 180) || Math.random() < level.jumpChance;
        plan.drop = dy > 40;
    }

    bot.keys.a = plan.dir < 0;
    bot.keys.d = plan.dir > 0;
    bot.keys.s = plan.drop;
    bot.keys.w = plan.jump && bot.onGround;
    if (bot.keys.w) plan.jump = false;
    if (plan.dir === 0 && Math.abs(dx) > 2) bot.facing = Math.sign(dx); // turn to face you

    // Block: decide once each time you start an attack nearby
    if (target.swing !== ai.lastSwingSeen) {
        ai.lastSwingSeen = target.swing;
        const eggComing = Math.abs(dy) < PLAYER_SIZE && Math.abs(dx) < EGG_RANGE &&
            dx * target.facing < 0; // they're facing us
        if (target.attacking && eggComing && Math.random() < level.blockChance) {
            ai.blockUntil = simTick + Math.ceil(Math.abs(dx) / EGG_SPEED) + 12;
        }
    }
    bot.blocking = simTick < ai.blockUntil;

    // Attack when you're in reach and in front
    const facingTarget = dx * bot.facing >= -PLAYER_SIZE / 4;
    const inReach = Math.abs(dy) < PLAYER_SIZE * 0.6 && Math.abs(dx) < EGG_RANGE - 40;
    if (!bot.blocking && inReach && facingTarget && Math.random() < level.attackChance) {
        tryAttack(bot);
    }
}

/* =====================================================================
   Chat: kept family friendly. Every message is filtered by the game that
   SHOWS it (so a modified game can't skip the filter), links, emails and
   phone numbers are hidden, and messages are rate limited.
   ===================================================================== */

const CHAT_MAX = 100;
const CHAT_COOLDOWN = 1500;   // ms between messages from one player
const CHAT_LOG_SIZE = 8;
const CHAT_KEY = 'birdQuestXChat';

// Blocked even inside other words ("fuuuck", "bullshit")
const BAD_ROOTS = ['fuck', 'fuk', 'fck', 'shit', 'bitch', 'cunt', 'nigg', 'faggot', 'fagot', 'whore',
    'slut', 'pussy', 'penis', 'vagina', 'boob', 'porn', 'dildo', 'bastard', 'retard', 'rape', 'molest', 'wank',
    'jizz', 'motherf', 'asshole', 'dumbass', 'jackass', 'killyourself', 'nazi', 'hitler', 'kike',
    'chink', 'tranny', 'horny', 'sexy'];
// Blocked only as a whole word (so "class", "hello", "cockpit", "scrap" are fine)
const BAD_WORDS = ['ass', 'arse', 'dick', 'cock', 'tit', 'tits', 'piss', 'damn', 'hell', 'crap', 'fag', 'hoe',
    'sex', 'nude', 'nudes', 'cum', 'kys', 'wtf', 'stfu', 'gtfo', 'omfg', 'spic', 'idiot', 'stupid', 'dumb',
    'loser', 'kill', 'die'];
const LEET = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', '$': 's', '!': 'i', '+': 't' };

let chatEnabled = true;
let lastChatSent = 0;
const chatLastFrom = new Map(); // who -> time of their last message

function normalizeWord(word) {
    return word.toLowerCase().split('').map(c => LEET[c] || c).join('').replace(/[^a-z]/g, '');
}

function isBadWord(word) {
    const plain = normalizeWord(word);
    if (!plain) return false;
    const squashed = plain.replace(/(.)\1+/g, '$1'); // "fuuuuck" -> "fuck"
    return [plain, squashed].some(w => BAD_WORDS.includes(w) || BAD_ROOTS.some(root => w.includes(root)));
}

function filterChat(text) {
    let clean = String(text || '')
        .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, CHAT_MAX);
    // Personal info and links
    clean = clean
        .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[hidden]')
        .replace(/(?:https?:\/\/|www\.)\S+/gi, '[hidden]')
        .replace(/\S+\.(?:com|net|org|gg|io|co|me|tv|xyz|ly|app)\b\S*/gi, '[hidden]')
        .replace(/(?:\+?\d[\s().-]*){7,}/g, '[hidden]');
    // Spelled out with spaces or dots: "f u c k"
    clean = clean.replace(/\b(?:\w[\s._-]){2,}\w\b/g, (letters) => {
        const joined = letters.replace(/[\s._-]/g, '');
        return isBadWord(joined) ? '*'.repeat(joined.length) : letters;
    });
    // Word by word
    return clean.split(' ').map(word => (isBadWord(word) ? '*'.repeat(Math.max(3, word.length)) : word)).join(' ');
}

function setupChat() {
    try { chatEnabled = localStorage.getItem(CHAT_KEY) !== 'off'; } catch (e) { /* storage blocked */ }
    const form = document.getElementById('chat-form');
    const input = document.getElementById('chat-input');
    form.addEventListener('submit', (e) => {
        e.preventDefault();
        sendChat(input.value);
        input.value = '';
        input.blur();
    });
    input.addEventListener('keydown', (e) => { if (e.key === 'Escape') input.blur(); });
    document.getElementById('chat-toggle').addEventListener('click', () => {
        chatEnabled = !chatEnabled;
        try { localStorage.setItem(CHAT_KEY, chatEnabled ? 'on' : 'off'); } catch (e) { /* storage blocked */ }
        updateChatVisibility();
    });
    // Press T to start typing
    window.addEventListener('keydown', (e) => {
        if (e.key.toLowerCase() === 't' && !isTyping(e) && chatEnabled && chatAvailable()) {
            e.preventDefault();
            const p = controlled();
            Object.keys(p.keys).forEach(k => { p.keys[k] = false; });
            p.blocking = false;
            input.focus();
        }
    });
    updateChatVisibility();
}

function chatAvailable() {
    if (ffa.active) return ffa.isHost || (ffa.welcomed && ffa.hostVerified);
    return match.phase !== 'idle' && !botMatch && !!connection;
}

function updateChatVisibility() {
    const panel = document.getElementById('chat');
    if (!panel) return;
    panel.hidden = !chatAvailable();
    panel.classList.toggle('chat-off', !chatEnabled);
    document.getElementById('chat-toggle').textContent = chatEnabled ? 'Chat: On' : 'Chat: Off';
}

function clearChat() {
    document.getElementById('chat-log').replaceChildren();
    chatLastFrom.clear();
    setTimeout(updateChatVisibility, 0);
}

function addChatLine(from, text, kind) {
    const log = document.getElementById('chat-log');
    const line = document.createElement('li');
    line.className = `chat-line chat-${kind}`;
    if (from) {
        const who = document.createElement('b');
        who.textContent = `${from}: `;
        line.appendChild(who);
    }
    line.appendChild(document.createTextNode(text));
    log.appendChild(line);
    while (log.children.length > CHAT_LOG_SIZE) log.firstChild.remove();
    log.scrollTop = log.scrollHeight;
}

// Show someone else's message (filtered and rate limited here, on our side)
function receiveChat(from, text, kind, senderKey = from) {
    const now = Date.now();
    if (now - (chatLastFrom.get(senderKey) || 0) < CHAT_COOLDOWN - 300) return ''; // spam
    const clean = filterChat(text);
    if (!clean) return '';
    chatLastFrom.set(senderKey, now);
    if (chatEnabled) addChatLine(from, clean, kind);
    return clean;
}

function sendChat(raw) {
    if (!chatEnabled || !chatAvailable()) return;
    const now = Date.now();
    if (now - lastChatSent < CHAT_COOLDOWN) {
        addChatLine('', 'Slow down a little!', 'system');
        return;
    }
    const clean = filterChat(raw);
    if (!clean) return;
    lastChatSent = now;
    if (ffa.active && ffa.isHost) {
        addChatLine(myName, clean, 'me');
        ffaBroadcast({ type: 'ffaChat', from: myName, text: clean });
    } else if (ffa.active) {
        // The host filters it again and shows it to everyone (us included)
        if (connection && connection.open) connection.send({ type: 'chat', text: clean });
    } else {
        addChatLine(myName, clean, 'me');
        send({ type: 'chat', text: clean });
    }
}

/* =====================================================================
   Free For All. Only the Owner or CoOwner can host (the database only
   lets them create FFA rooms). Anyone with an account joins with the
   code, and the host can add bots. The host's game runs the whole match:
   everyone else only sends the keys they press, so there's nothing to
   cheat with. The host also gets admin powers over the room.
   ===================================================================== */

const FFA_ROOM_PREFIX = 'bqx-ffa-';
const FFA_MAX_BIRDS = 8;
// Public FFA: anyone with an account can jump in, nobody has to host it.
// The first bird in a public room quietly runs it; rounds start by themselves.
const FFA_PUBLIC_PREFIX = 'bqx-ffa-pub-';
const FFA_PUBLIC_SLOTS = 5;          // room 1 fills up first, then room 2...
const FFA_PUBLIC_COUNTDOWN = 5;      // seconds between rounds
const FFA_PUBLIC_BOT_WAIT = 10000;   // alone this long? a bot joins so you can play
const HOST_UID_PATTERN = /^[A-Za-z0-9_-]{10,128}$/;
const FAR_AWAY = Object.freeze({ x: -10000, y: -10000 });

const ffa = {
    active: false,
    isHost: false,
    code: '',
    myId: '',
    hostUid: null,
    hostVerified: false,
    welcomed: false,
    players: [],
    conns: new Map(),
    proxy: null,       // joiner: the keys we press, sent to the host
    party: false,
    winnerId: null,
    nextBotId: 1,
    public: false,     // a public room (no host controls, rounds start by themselves)
    slot: 1,
    publicTimer: null,
    countdown: 0,
    aloneSince: 0,
    joinTries: 0
};

function ffaPlayer(id) { return ffa.players.find(p => p.id === id); }

function controlled() {
    if (!ffa.active) return me();
    return (ffa.isHost && ffaPlayer('host')) || ffa.proxy || me();
}

function makeFfaPlayer(id, info) {
    return Object.assign(makePlayer(0, 1), {
        id,
        name: cleanName(info.name) || 'Player',
        character: BIRDS[info.character] ? info.character : 'chicken',
        avatar: isValidAvatar(info.avatar) ? info.avatar : '',
        uid: typeof info.uid === 'string' ? info.uid : null,
        isBot: !!info.isBot,
        alive: true,
        frozen: false,
        muted: false,
        wins: Number.isFinite(info.wins) ? info.wins : 0,
        inputSwing: 0,
        input: null,
        ai: info.isBot
            ? { level: BOT_LEVELS[info.level] ? info.level : 'normal', nextThink: 0, plan: { dir: 0, jump: false, drop: false }, blockUntil: 0, lastSwingSeen: 0 }
            : null
    });
}

function setupFFA() {
    document.getElementById('ffa-public-btn').addEventListener('click', () => { ffa.joinTries = 0; joinPublicFFA(1); });
    ui.ffaHostBtn.addEventListener('click', hostFFA);
    document.getElementById('ffa-join-btn').addEventListener('click', joinFFA);
    ui.ffaCode.addEventListener('keydown', (e) => { if (e.key === 'Enter') joinFFA(); });
    document.getElementById('ffa-add-bot-btn').addEventListener('click', ffaAddBot);
    document.getElementById('ffa-clear-bots-btn').addEventListener('click', () => {
        if (!ffa.isHost || match.phase !== 'idle') return;
        ffa.players = ffa.players.filter(p => !p.isBot);
        ffaBroadcastRoster();
    });
    ui.ffaStartBtn.addEventListener('click', ffaStartRound);
    document.getElementById('ffa-leave-btn').addEventListener('click', () => leaveFFA());
}

/* ---------- Host side ---------- */

async function hostFFA() {
    if (!staffRole()) return showStatus('Only the Owner and CoOwner can host FFA rooms.', 'error');
    const action = newLobbyAction();
    randomMatchActive = false;
    closeNetwork();
    resetLobbyUi();
    showStatus('Creating FFA room...', 'info');

    let code = '';
    try {
        for (let i = 0; i < 6 && !code; i++) {
            const candidate = generateRoomCode();
            if (!(await get(ref(database, `ffaRooms/${candidate}`))).exists()) code = candidate;
        }
        if (action !== lobbyAction) return; // they picked something else meanwhile
        if (!code) return showStatus('Could not make a room code. Try again.', 'error');
        const roomRef = ref(database, `ffaRooms/${code}`);
        await set(roomRef, { host: signedInUser.uid, createdAt: Date.now() });
        if (action !== lobbyAction) {
            remove(roomRef).catch(() => {});
            return;
        }
        onDisconnect(roomRef).remove(); // the room closes if we lose connection
    } catch (error) {
        if (action !== lobbyAction) return;
        return showStatus(`Could not create the room: ${error.message}. Publish the database rules.`, 'error');
    }

    Object.assign(ffa, { active: true, isHost: true, code, myId: 'host', hostUid: signedInUser.uid, hostVerified: true, welcomed: true, players: [], winnerId: null, party: false });
    ffa.conns.clear();
    ffa.players.push(makeFfaPlayer('host', { name: myName, character: selectedCharacter, avatar: myAvatar, uid: signedInUser.uid }));
    match.phase = 'idle';
    match.round = 0;

    const currentPeer = new Peer(FFA_ROOM_PREFIX + code);
    peer = currentPeer;
    currentPeer.on('open', () => { if (peer === currentPeer) renderFFALobby('Share the code! Players join from "Free For All" in the lobby.'); });
    currentPeer.on('connection', (conn) => {
        if (peer !== currentPeer) return conn.close();
        ffaAcceptConnection(conn);
    });
    currentPeer.on('error', (err) => {
        if (peer !== currentPeer) return;
        if (err.type === 'unavailable-id') leaveFFA('That room code was busy. Try hosting again.');
        else if (err.type !== 'peer-unavailable') renderFFALobby('Connection problem: ' + err.type);
    });

    showStatus('', '');
    showScreen('ffa');
    clearChat();
    renderFFALobby('Starting room...');
}

function ffaRefuse(conn, reason, full = false) {
    try { conn.send({ type: 'ffaRefuse', reason, full }); } catch (e) { /* closed */ }
    setTimeout(() => conn.close(), 400);
}

function ffaAcceptConnection(conn) {
    const pending = { info: null, challenge: null, timer: null };

    // Public rooms have no database entry, so tell joiners which account runs this room
    const sendHostId = () => { if (ffa.public) conn.send({ type: 'ffaHostId', uid: signedInUser.uid }); };
    if (conn.open) sendHostId();
    else conn.on('open', sendHostId);

    conn.on('data', async (data) => {
        if (!data || typeof data !== 'object' || !ffa.active || !ffa.isHost) return;
        const player = ffaPlayer(conn.peer);

        switch (data.type) {
            case 'ffaJoin': {
                if (pending.info || player) return;
                if (match.phase !== 'idle' && !ffa.public) return ffaRefuse(conn, 'A round is being played. Try again in a moment.');
                if (ffa.players.filter(p => !p.isBot).length >= FFA_MAX_BIRDS) return ffaRefuse(conn, 'The room is full.', true);
                if (typeof data.uid !== 'string' || !/^[A-Za-z0-9_-]{10,128}$/.test(data.uid)) {
                    return ffaRefuse(conn, 'You need an account to join FFA.');
                }
                if (ffa.players.some(p => p.uid === data.uid)) return ffaRefuse(conn, "You're already in this room.");
                pending.info = data;
                pending.challenge = randomChallenge();
                conn.send({ type: 'prove', challenge: pending.challenge });
                pending.timer = setTimeout(() => {
                    if (!ffaPlayer(conn.peer)) ffaRefuse(conn, "Couldn't confirm your account.");
                }, PROOF_TIMEOUT);
                break;
            }
            case 'proved': {
                if (!pending.challenge || player) return;
                clearTimeout(pending.timer);
                let ok = false;
                try {
                    ok = (await get(ref(database, `matchProofs/${pending.info.uid}/${pending.challenge}`))).val() === true;
                } catch (error) { console.error('FFA proof check failed:', error); }
                if (!ok) return ffaRefuse(conn, "Couldn't confirm your account.");
                if (ffa.public) {
                    if (ffa.players.filter(p => !p.isBot).length >= FFA_MAX_BIRDS) return ffaRefuse(conn, 'The room is full.', true);
                    // Make room by sending a bot home (between rounds)
                    if (match.phase === 'idle' && ffa.players.length >= FFA_MAX_BIRDS) {
                        const bot = ffa.players.find(p => p.isBot);
                        if (bot) ffa.players = ffa.players.filter(p => p !== bot);
                    }
                } else if (match.phase !== 'idle' || ffa.players.length >= FFA_MAX_BIRDS) {
                    return ffaRefuse(conn, 'The room is full or a round is being played.');
                }
                const newcomer = makeFfaPlayer(conn.peer, { ...pending.info, isBot: false, wins: 0 });
                if (match.phase !== 'idle') newcomer.alive = false; // public room: watch, then play next round
                ffa.players.push(newcomer);
                ffa.conns.set(conn.peer, conn);
                conn.send({ type: 'ffaWelcome', yourId: conn.peer });
                ffaBroadcastRoster();
                addChatLine('', `${cleanName(pending.info.name) || 'Player'} joined.`, 'system');
                break;
            }
            case 'prove': // the joiner checks we really are this room's host
                proveMyAccount(data.challenge, conn);
                break;
            case 'ffaInput':
                if (player) player.input = data;
                break;
            case 'chat': {
                if (!player || player.muted) return;
                const clean = receiveChat(player.name, data.text, 'opponent', player.id);
                if (clean) ffaBroadcast({ type: 'ffaChat', from: player.name, text: clean });
                break;
            }
        }
    });

    conn.on('close', () => {
        if (!ffa.active || !ffa.isHost) return;
        ffa.conns.delete(conn.peer);
        const player = ffaPlayer(conn.peer);
        if (player) {
            ffa.players = ffa.players.filter(p => p !== player);
            ffaBroadcastRoster();
            addChatLine('', `${player.name} left.`, 'system');
        }
    });
}

function ffaBroadcast(msg) {
    ffa.conns.forEach(conn => { if (conn.open) conn.send(msg); });
}

function ffaRosterInfo() {
    return ffa.players.map(p => ({
        id: p.id, name: p.name, character: p.character, avatar: p.avatar,
        uid: p.uid, isBot: p.isBot, wins: p.wins, muted: p.muted
    }));
}

function ffaBroadcastRoster() {
    ffaBroadcast({ type: 'ffaRoster', players: ffaRosterInfo() });
    if (match.phase === 'idle') renderFFALobby();
    renderRoomPowers();
}

function ffaAddBot() {
    if (!ffa.isHost || match.phase !== 'idle') return;
    if (ffa.players.length >= FFA_MAX_BIRDS) return renderFFALobby('The room is full.');
    ffaPushBot(BOT_LEVELS[ui.ffaBotLevel.value] ? ui.ffaBotLevel.value : 'normal');
}

function ffaPushBot(level) {
    const birds = Object.keys(BIRDS);
    const number = ffa.nextBotId++;
    ffa.players.push(makeFfaPlayer(`bot${number}`, {
        name: `${BOT_LEVELS[level].label} Bot ${number}`,
        character: birds[Math.floor(Math.random() * birds.length)],
        isBot: true,
        level
    }));
    ffaBroadcastRoster();
}

function ffaSpawn(player, index, count) {
    const x = count <= 1 ? 375 : 40 + index * ((CANVAS_WIDTH - PLAYER_SIZE - 80) / (count - 1));
    const facing = x < CANVAS_WIDTH / 2 ? 1 : -1;
    const keep = {
        id: player.id, name: player.name, character: player.character, avatar: player.avatar, uid: player.uid,
        isBot: player.isBot, wins: player.wins, muted: player.muted, ai: player.ai,
        swing: player.swing, inputSwing: player.inputSwing, myFx: player.myFx
    };
    Object.assign(player, makePlayer(x, facing), keep, { alive: true, frozen: false, input: null });
}

function ffaStartRound() {
    if (!ffa.isHost || match.phase !== 'idle') return;
    if (ffa.players.length < 2) return renderFFALobby('Add a bot or wait for someone to join first.');
    simTick = 0;
    fx = currentEventFx();
    ffa.party = fx.party || roomParty;
    ffa.winnerId = null;
    ffa.players.forEach((p, i) => ffaSpawn(p, i, ffa.players.length));
    eggs = [];
    juice.clearJuice();
    nests = ffa.players.map(p => p.x);
    applyMyFx();
    match.round += 1;
    match.phase = 'intro';
    match.phaseTime = performance.now();
    ffaShowGame();
    ffaBroadcastState(performance.now());
}

function ffaBackToLobby() {
    match.phase = 'idle';
    ffaBroadcastState(performance.now());
    ffaBroadcastRoster();
    showScreen('ffa');
    const winner = ffaPlayer(ffa.winnerId);
    renderFFALobby(winner ? `${winner.name} won! Start another round?` : 'Start another round?');
    renderRoomPowers();
}

function ffaApplyInput(player) {
    const input = player.input;
    if (!input || player.frozen) {
        Object.keys(player.keys).forEach(k => { player.keys[k] = false; });
        player.blocking = false;
        return;
    }
    const keys = input.keys || {};
    player.keys.w = keys.w === true;
    player.keys.a = keys.a === true;
    player.keys.s = keys.s === true;
    player.keys.d = keys.d === true;
    player.blocking = input.blocking === true;
    // Their attack counter went up: try to attack (we enforce the cooldown)
    if (Number.isFinite(input.swing) && input.swing > player.inputSwing) {
        player.inputSwing = input.swing;
        tryAttack(player);
    }
}

function ffaStep(now) {
    simTick++;

    if (!ffa.isHost) {
        // Joiner: only send our keys. The host moves everyone.
        const proxy = ffa.proxy;
        if (proxy.attacking && simTick >= proxy.attackEndTick) proxy.attacking = false;
        if ((match.phase === 'intro' || match.phase === 'fight') && simTick % 2 === 0 && connection && connection.open) {
            connection.send({ type: 'ffaInput', keys: { ...proxy.keys }, blocking: proxy.blocking, swing: proxy.swing });
        }
        return;
    }

    const elapsed = now - match.phaseTime;
    if (match.phase === 'intro' && elapsed >= ROUND_INTRO_TIME) {
        match.phase = 'fight';
        match.phaseTime = now;
    }
    const roundFrozen = match.phase !== 'fight';
    const alive = ffa.players.filter(p => p.alive);

    for (const p of alive) {
        const frozen = roundFrozen || p.frozen;
        if (p.isBot) {
            if (!frozen) {
                const target = alive.filter(o => o !== p).reduce((best, o) =>
                    (!best || Math.hypot(o.x - p.x, o.y - p.y) < Math.hypot(best.x - p.x, best.y - p.y) ? o : best), null);
                if (target) botThink(p, target, p.ai);
            }
        } else if (p.id !== 'host') {
            ffaApplyInput(p);
        }
        if (frozen) {
            p.attacking = false;
            p.blocking = false;
        }
        updatePlayer(p, FAR_AWAY, frozen); // birds pass through each other in FFA
    }

    stepEggs(alive, (egg, target) => {
        if (!roundFrozen) target.health = Math.max(0, target.health - hitDamage(target.blocking, egg.owner));
    });

    if (match.phase === 'fight') {
        let changed = false;
        alive.forEach(p => { if (p.health <= 0) { p.alive = false; changed = true; } });
        if (changed) renderRoomPowers();
        const standing = ffa.players.filter(p => p.alive);
        if (standing.length <= 1) {
            ffa.winnerId = standing[0] ? standing[0].id : null;
            if (standing[0]) standing[0].wins += 1;
            match.phase = 'roundOver';
            match.phaseTime = now;
        }
    } else if (match.phase === 'roundOver' && elapsed >= ROUND_END_DELAY) {
        ffaBackToLobby();
        return;
    }

    if (simTick % 2 === 0) ffaBroadcastState(now);
}

function ffaBroadcastState(now) {
    const round1 = (n) => Math.round(n * 10) / 10;
    ffaBroadcast({
        type: 'ffaState',
        phase: match.phase,
        elapsed: Math.round(now - match.phaseTime),
        round: match.round,
        winnerId: ffa.winnerId,
        party: ffa.party,
        players: ffa.players.map(p => ({
            id: p.id, x: round1(p.x), y: round1(p.y), vy: round1(p.vy), facing: p.facing,
            health: p.health, alive: p.alive, blocking: p.blocking, attacking: p.attacking, frozen: p.frozen
        })),
        eggs: eggs.map(e => ({ x: round1(e.x), y: round1(e.y), dir: e.dir, traveled: e.traveled })),
        nests: nests.map(round1)
    });
}

/* ---------- Admin powers: in your FFA room or your bot match ---------- */

function applyPower(p, host, action, canRevive) {
    switch (action) {
        case 'kill':
            if (p.alive !== false) p.health = 0;
            break;
        case 'heal':
            if (p.alive !== false) p.health = MAX_HEALTH;
            break;
        case 'revive':
            if (p.alive === false && canRevive) {
                p.alive = true;
                p.health = MAX_HEALTH;
                p.x = host ? host.x : 375;
                p.y = 0;
                p.vy = 0;
            }
            break;
        case 'teleport':
            if (host) {
                p.x = Math.max(0, Math.min(CANVAS_WIDTH - PLAYER_SIZE, host.x + host.facing * 60));
                p.y = host.y;
                p.vy = 0;
            }
            break;
        case 'random': {
            const spot = PLATFORMS[Math.floor(Math.random() * PLATFORMS.length)];
            p.x = Math.max(0, Math.min(CANVAS_WIDTH - PLAYER_SIZE, spot.x + Math.random() * Math.max(1, spot.w - PLAYER_SIZE)));
            p.y = spot.y - PLAYER_SIZE - 1;
            p.vy = 0;
            break;
        }
        case 'freeze':
            p.frozen = !p.frozen;
            break;
        case 'launch':
            p.vy = -24;
            p.onGround = false;
            break;
        case 'mute':
            if (!p.isBot) p.muted = !p.muted;
            break;
    }
}

function roomPower(id, action) {
    if (!isAdmin()) return;

    // Practice bot match: powers work on the bot (and on you for heals)
    if (botMatch && !ffa.active && match.phase !== 'idle') {
        const target = id === 'me' ? me() : them();
        applyPower(target, me(), action, false);
        renderRoomPowers();
        return;
    }

    if (!ffa.active || !ffa.isHost) return;
    const host = ffaPlayer('host');
    const targets = id === '*' ? ffa.players.filter(p => p.id !== 'host')
        : id === '*bots' ? ffa.players.filter(p => p.isBot)
        : id === 'me' ? [host]
        : [ffaPlayer(id)].filter(Boolean);
    targets.forEach(p => {
        if (action === 'kick') {
            if (match.phase !== 'idle' && !p.isBot) applyPower(p, host, 'kill');
            const conn = ffa.conns.get(p.id);
            if (conn) ffaRefuse(conn, 'You were removed from the room by the host.');
            ffa.players = ffa.players.filter(x => x !== p);
            ffa.conns.delete(p.id);
        } else {
            applyPower(p, host, action, match.phase === 'fight');
        }
    });
    if (action === 'mute' || action === 'kick') ffaBroadcastRoster();
    else renderRoomPowers();
}

function renderRoomPowers() {
    const section = document.getElementById('room-powers');
    if (!section) return;
    const inBot = botMatch && !ffa.active && match.phase !== 'idle';
    const show = isAdmin() && ((ffa.active && ffa.isHost) || inBot);
    section.hidden = !show;
    if (!show) return;
    const partyBtn = document.getElementById('room-party-btn');
    partyBtn.textContent = `Party Mode (this room): ${roomParty ? 'On' : 'Off'}`;
    partyBtn.classList.toggle('btn-primary', roomParty);
    partyBtn.setAttribute('aria-pressed', String(roomParty));
    document.getElementById('room-powers-all').hidden = inBot;
    document.getElementById('room-powers-title').textContent = inBot ? 'Bot match powers' : `Room powers · FFA ${ffa.code}`;

    const targets = inBot
        ? [Object.assign({}, them(), { id: 'bot', name: opponentName, isBot: true, alive: true })]
        : ffa.players.filter(p => p.id !== 'host');
    const list = document.getElementById('room-powers-list');
    if (!targets.length) {
        const empty = document.createElement('li');
        empty.className = 'admin-empty';
        empty.textContent = 'Nobody else is in the room yet.';
        list.replaceChildren(empty);
        return;
    }
    list.replaceChildren(...targets.map(p => {
        const row = document.createElement('li');
        row.className = 'admin-row';
        const label = document.createElement('span');
        label.textContent = `${p.name}${p.isBot ? ' (bot)' : ''}${p.alive === false ? ' (out)' : ''}${p.frozen ? ' (frozen)' : ''}${p.muted ? ' (muted)' : ''}`;
        row.appendChild(label);
        const actions = document.createElement('span');
        actions.className = 'power-buttons';
        const powers = [['kill', 'Kill'], ['heal', 'Heal'], ['teleport', 'Teleport to me'], ['random', 'Random spot'],
            ['freeze', p.frozen ? 'Unfreeze' : 'Freeze'], ['launch', 'Launch']];
        if (!inBot) {
            powers.splice(1, 0, ['revive', 'Revive']);
            if (!p.isBot) powers.push(['mute', p.muted ? 'Unmute' : 'Mute']);
            powers.push(['kick', p.isBot ? 'Remove' : 'Kick']);
        }
        powers.forEach(([action, text]) => actions.appendChild(makeFriendAction(text, () => roomPower(p.id, action))));
        row.appendChild(actions);
        return row;
    }));
}

/* ---------- Joining ---------- */

async function joinFFA() {
    const code = ui.ffaCode.value.trim().toUpperCase();
    if (!/^[A-HJ-NP-Z2-9]{4}$/.test(code)) return showStatus('Enter the 4-letter FFA room code.', 'error');
    if (!signedInUser) return showStatus('You need an account to join FFA. Sign in first.', 'error');
    if (isBanned) return showStatus('This account is banned from online matches.', 'error');

    const action = newLobbyAction();
    randomMatchActive = false;
    closeNetwork();
    resetLobbyUi();
    showStatus('Finding the FFA room...', 'info');
    let room = null;
    try {
        room = (await get(ref(database, `ffaRooms/${code}`))).val();
    } catch (error) {
        if (action !== lobbyAction) return;
        return showStatus(`Could not look up the room: ${error.message}`, 'error');
    }
    if (action !== lobbyAction) return; // they picked something else meanwhile
    if (!room || typeof room.host !== 'string') return showStatus('No FFA room with that code.', 'error');

    Object.assign(ffa, { active: true, isHost: false, code, myId: '', hostUid: room.host, hostVerified: false, welcomed: false, players: [], winnerId: null, party: false });
    ffa.proxy = makePlayer(0, 1);
    match.phase = 'idle';
    const challenge = randomChallenge();

    const currentPeer = new Peer();
    peer = currentPeer;
    currentPeer.on('open', () => {
        if (peer !== currentPeer) return;
        const conn = currentPeer.connect(FFA_ROOM_PREFIX + code, { reliable: true });
        connection = conn;
        conn.on('open', () => {
            conn.send({
                type: 'ffaJoin', name: myName, character: selectedCharacter || 'chicken',
                avatar: isValidAvatar(myAvatar) ? myAvatar : '', uid: signedInUser.uid
            });
            conn.send({ type: 'prove', challenge }); // check the host really owns this room
        });
        conn.on('data', (data) => { if (connection === conn) ffaJoinerData(conn, data, challenge); });
        conn.on('close', () => {
            if (connection !== conn || !ffa.active) return;
            if (ffa.public) publicRoomLost();
            else leaveFFA('The FFA room closed.');
        });
    });
    currentPeer.on('error', (err) => {
        if (peer !== currentPeer) return;
        leaveFFA(err.type === 'peer-unavailable' ? "That FFA room isn't open right now." : 'Connection error: ' + err.type);
    });
    setTimeout(() => {
        if (peer === currentPeer && ffa.active && !(ffa.welcomed && ffa.hostVerified)) leaveFFA("Couldn't join the FFA room.");
    }, PROOF_TIMEOUT + 4000);
}

async function ffaJoinerData(conn, data, challenge) {
    if (!data || typeof data !== 'object' || !ffa.active || ffa.isHost) return;
    switch (data.type) {
        case 'ffaHostId':
            // Public room: whoever runs it just has to prove they have an account
            if (ffa.public && !ffa.hostUid && typeof data.uid === 'string' && HOST_UID_PATTERN.test(data.uid)) {
                ffa.hostUid = data.uid;
            }
            break;
        case 'ffaNotice':
            if (match.phase === 'idle') renderFFALobby(String(data.text || '').slice(0, 120));
            break;
        case 'prove':
            proveMyAccount(data.challenge, conn);
            break;
        case 'proved': {
            if (ffa.hostVerified || !ffa.hostUid) return;
            let ok = false;
            try {
                ok = (await get(ref(database, `matchProofs/${ffa.hostUid}/${challenge}`))).val() === true;
            } catch (error) { console.error('Host check failed:', error); }
            if (!ok) return leaveFFA("That room's host couldn't be confirmed.");
            ffa.hostVerified = true;
            ffaMaybeShowLobby();
            break;
        }
        case 'ffaWelcome':
            if (typeof data.yourId !== 'string') return;
            ffa.myId = data.yourId;
            ffa.welcomed = true;
            ffaMaybeShowLobby();
            break;
        case 'ffaRefuse':
            if (ffa.public && data.full && ffa.slot < FFA_PUBLIC_SLOTS) {
                const next = ffa.slot + 1;
                leaveFFA('', true);
                joinPublicFFA(next); // that room is full, try the next one
                break;
            }
            leaveFFA(String(data.reason || 'You could not join.').slice(0, 120));
            break;
        case 'ffaRoster':
            ffaApplyRoster(data.players);
            break;
        case 'ffaState':
            if (ffa.hostVerified && ffa.welcomed) ffaApplyState(data);
            break;
        case 'ffaChat':
            if (ffa.hostVerified && chatEnabled) {
                const clean = filterChat(data.text); // filter again on our side
                const from = cleanName(data.from) || 'Player';
                if (clean) addChatLine(from, clean, from === myName ? 'me' : 'opponent');
            }
            break;
        case 'ffaClosed':
            if (ffa.public) publicRoomLost();
            else leaveFFA('The host closed the FFA room.');
            break;
    }
}

function ffaMaybeShowLobby() {
    if (!ffa.welcomed || !ffa.hostVerified) return;
    showStatus('', '');
    showScreen('ffa');
    clearChat();
    renderFFALobby(ffa.public ? 'Joined! The next round starts by itself.' : 'Waiting for the host to start...');
}

function ffaApplyRoster(list) {
    if (!Array.isArray(list)) return;
    ffa.players = list.slice(0, FFA_MAX_BIRDS).filter(info => info && typeof info.id === 'string').map(info => {
        const player = ffaPlayer(info.id) || makeFfaPlayer(info.id, info);
        player.name = cleanName(info.name) || 'Player';
        player.wins = Number.isFinite(info.wins) ? info.wins : 0;
        player.muted = !!info.muted;
        player.isBot = !!info.isBot;
        player.avatar = isValidAvatar(info.avatar) ? info.avatar : '';
        player.uid = typeof info.uid === 'string' ? info.uid : null;
        return player;
    });
    if (match.phase === 'idle') renderFFALobby();
}

function ffaApplyState(state) {
    const before = match.phase;
    const phase = ['idle', 'intro', 'fight', 'roundOver'].includes(state.phase) ? state.phase : 'idle';
    match.phase = phase;
    if (phase !== before) match.phaseTime = performance.now() - (Number(state.elapsed) || 0);
    if (Number.isFinite(state.round)) match.round = state.round;
    ffa.winnerId = typeof state.winnerId === 'string' ? state.winnerId : null;
    ffa.party = !!state.party;
    // The host runs the eggs; we just draw them
    eggs = (Array.isArray(state.eggs) ? state.eggs : []).slice(0, 64)
        .filter(e => e && [e.x, e.y, e.traveled].every(Number.isFinite))
        .map(e => ({ owner: null, swing: 0, dir: e.dir === -1 ? -1 : 1, x: e.x, y: e.y, traveled: e.traveled, live: false }));
    nests = (Array.isArray(state.nests) ? state.nests : []).slice(0, FFA_MAX_BIRDS).filter(Number.isFinite);
    (Array.isArray(state.players) ? state.players : []).forEach(sp => {
        const p = sp && ffaPlayer(sp.id);
        if (!p || ![sp.x, sp.y, sp.health].every(Number.isFinite)) return;
        p.x = sp.x;
        p.y = sp.y;
        p.vy = Number.isFinite(sp.vy) ? sp.vy : 0;
        p.facing = sp.facing === -1 ? -1 : 1;
        p.health = sp.health;
        p.alive = !!sp.alive;
        p.blocking = !!sp.blocking;
        p.attacking = !!sp.attacking;
        p.frozen = !!sp.frozen;
    });
    if (phase !== 'idle' && before === 'idle') ffaShowGame();
    if (phase === 'idle' && before !== 'idle') {
        showScreen('ffa');
        const winner = ffaPlayer(ffa.winnerId);
        renderFFALobby(winner ? `${winner.name} won the round! Waiting for the host...` : 'Waiting for the host...');
    }
}

/* ---------- Shared ---------- */

function ffaShowGame() {
    ui.gameScreen.classList.add('ffa-mode');
    ui.hudRound.textContent = 'Free For All';
    refreshFxLabel();
    showScreen('game');
    updateChatVisibility();
    if (!loopRunning) {
        lastFrameTime = performance.now();
        stepAccumulator = 0;
    }
    startLoop();
}

function renderFFALobby(message) {
    if (!ffa.active) return;
    const code = document.createElement('strong');
    code.textContent = ffa.public ? `Public FFA · Room ${ffa.slot}` : ffa.code;
    ui.ffaCodeDisplay.replaceChildren(...(ffa.public ? [code] : [document.createTextNode('Room code: '), code]));
    if (message !== undefined) {
        ui.ffaStatus.textContent = message;
        ui.ffaStatus.hidden = !message;
    }
    ui.ffaHostControls.hidden = !ffa.isHost || ffa.public;
    ui.ffaStartBtn.disabled = ffa.players.length < 2;
    ui.ffaPlayers.replaceChildren(...ffa.players.map(p => {
        const row = document.createElement('li');
        row.className = 'friend-entry';
        const label = document.createElement('span');
        label.className = 'friend-label';
        const img = document.createElement('img');
        img.className = 'mini-avatar';
        img.alt = '';
        img.src = avatarSrc(p.avatar);
        const name = document.createElement('span');
        name.textContent = `${p.name}${p.isBot ? ' (bot)' : ''}${p.id === ffa.myId ? ' (you)' : ''}${p.id === 'host' && !ffa.public ? ' · host' : ''}`;
        const extra = document.createElement('code');
        extra.textContent = `${BIRDS[p.character].name} · ${p.wins} win${p.wins === 1 ? '' : 's'}${p.muted ? ' · muted' : ''}`;
        label.append(img, name, ...makeTagPills(p.uid), extra);
        row.appendChild(label);
        if (ffa.isHost && p.id !== 'host' && (!ffa.public || isAdmin())) {
            row.appendChild(makeFriendAction(p.isBot ? 'Remove' : 'Kick', () => roomPower(p.id, 'kick')));
        }
        return row;
    }));
    updateChatVisibility();
}

// quiet: we're about to join another public room, so don't flash the menu
function leaveFFA(message, quiet = false) {
    if (!ffa.active) return;
    const wasHost = ffa.isHost;
    const code = ffa.code;
    const wasPublic = ffa.public;
    const conns = [...ffa.conns.values()];
    if (wasHost) {
        ffaBroadcast({ type: 'ffaClosed' });
        if (!wasPublic) remove(ref(database, `ffaRooms/${code}`)).catch(() => {});
    }
    clearInterval(ffa.publicTimer);
    eggs = [];
    nests = [];
    roomParty = false;
    Object.assign(ffa, { active: false, isHost: false, code: '', myId: '', players: [], winnerId: null, welcomed: false, hostVerified: false, public: false, publicTimer: null, countdown: 0, aloneSince: 0 });
    ffa.conns.clear();
    match.phase = 'idle';
    fx = { ...NO_FX };
    ui.gameScreen.classList.remove('ffa-mode');
    // Give the goodbye message a moment to send before closing
    const oldPeer = peer;
    const oldConnection = connection;
    peer = null;
    connection = null;
    setTimeout(() => {
        conns.forEach(c => { try { c.close(); } catch (e) { /* already closed */ } });
        if (oldConnection) oldConnection.close();
        if (oldPeer) oldPeer.destroy();
    }, 300);
    renderRoomPowers();
    if (quiet) return;
    showScreen('menu');
    showStatus(message || '', message ? 'error' : '');
    updateChatVisibility();
}

/* ---------- Public FFA (no host needed) ---------- */

// Try public room `slot`: join whoever runs it, or run it ourselves if it's empty
function joinPublicFFA(slot = 1) {
    if (!signedInUser) return showStatus('You need an account to play FFA. Sign in first.', 'error');
    if (isBanned) return showStatus('This account is banned from online matches.', 'error');
    if (slot > FFA_PUBLIC_SLOTS) return showStatus('Every public FFA room is full. Try again soon!', 'error');
    if (++ffa.joinTries > 20) return showStatus("Couldn't get into a public FFA room. Try again.", 'error');

    newLobbyAction();
    randomMatchActive = false;
    stopMatch();
    closeNetwork();
    resetLobbyUi();
    showScreen('menu');
    showStatus('Finding a public FFA room...', 'info');

    Object.assign(ffa, {
        active: true, isHost: false, public: true, slot, code: `P${slot}`, myId: '', hostUid: null,
        hostVerified: false, welcomed: false, players: [], winnerId: null, party: false
    });
    ffa.proxy = makePlayer(0, 1);
    match.phase = 'idle';
    const challenge = randomChallenge();
    const roomId = FFA_PUBLIC_PREFIX + slot;

    const currentPeer = new Peer();
    peer = currentPeer;
    currentPeer.on('open', () => {
        if (peer !== currentPeer) return;
        const conn = currentPeer.connect(roomId, { reliable: true });
        connection = conn;
        conn.on('open', () => {
            conn.send({
                type: 'ffaJoin', name: myName, character: selectedCharacter || 'chicken',
                avatar: isValidAvatar(myAvatar) ? myAvatar : '', uid: signedInUser.uid
            });
            conn.send({ type: 'prove', challenge });
        });
        conn.on('data', (data) => { if (connection === conn) ffaJoinerData(conn, data, challenge); });
        conn.on('close', () => {
            if (connection === conn && ffa.active) publicRoomLost();
        });
    });
    currentPeer.on('error', (err) => {
        if (peer !== currentPeer) return;
        if (err.type === 'peer-unavailable') {
            // Nobody is running this room yet: we'll run it
            runPublicFFA(slot);
        } else {
            leaveFFA('Connection error: ' + err.type);
        }
    });
    setTimeout(() => {
        if (peer === currentPeer && ffa.active && !ffa.isHost && !(ffa.welcomed && ffa.hostVerified)) {
            leaveFFA("Couldn't join the public FFA room.");
        }
    }, PROOF_TIMEOUT + 4000);
}

// The bird running our public room left: find (or become) the new one
function publicRoomLost() {
    leaveFFA('', true);
    showScreen('menu');
    showStatus('The room changed hands, finding it again...', 'info');
    ffa.joinTries = 0;
    // Wait a random moment so everyone doesn't try to run the room at once
    const action = lobbyAction;
    setTimeout(() => { if (action === lobbyAction && !ffa.active && match.phase === 'idle') joinPublicFFA(1); }, 400 + Math.random() * 1600);
}

function runPublicFFA(slot) {
    closeNetwork();
    Object.assign(ffa, {
        active: true, isHost: true, public: true, slot, code: `P${slot}`, myId: 'host',
        hostUid: signedInUser.uid, hostVerified: true, welcomed: true, players: [], winnerId: null,
        party: false, countdown: 0, aloneSince: Date.now()
    });
    ffa.conns.clear();
    ffa.players.push(makeFfaPlayer('host', { name: myName, character: selectedCharacter, avatar: myAvatar, uid: signedInUser.uid }));
    match.phase = 'idle';
    match.round = 0;

    const currentPeer = new Peer(FFA_PUBLIC_PREFIX + slot);
    peer = currentPeer;
    currentPeer.on('connection', (conn) => {
        if (peer !== currentPeer) return conn.close();
        ffaAcceptConnection(conn);
    });
    currentPeer.on('error', (err) => {
        if (peer !== currentPeer) return;
        if (err.type === 'unavailable-id') {
            // Someone else started running it a moment before us: join them
            leaveFFA('', true);
            joinPublicFFA(slot);
        } else if (err.type !== 'peer-unavailable') {
            renderFFALobby('Connection problem: ' + err.type);
        }
    });

    clearInterval(ffa.publicTimer);
    ffa.publicTimer = setInterval(publicFfaTick, 1000);
    showStatus('', '');
    showScreen('ffa');
    clearChat();
    renderFFALobby('You opened a public room. Others join automatically.');
}

function publicNotice(text) {
    renderFFALobby(text);
    ffaBroadcast({ type: 'ffaNotice', text });
}

// Runs every second in the public room we're running: fills in bots, starts rounds
function publicFfaTick() {
    if (!ffa.active || !ffa.isHost || !ffa.public) {
        clearInterval(ffa.publicTimer);
        return;
    }
    if (match.phase !== 'idle') {
        ffa.countdown = 0;
        return;
    }
    const humans = ffa.players.filter(p => !p.isBot).length;
    const bots = ffa.players.filter(p => p.isBot).length;
    if (humans >= 2 && bots) {
        ffa.players = ffa.players.filter(p => !p.isBot); // real birds are here, bots go home
        ffaBroadcastRoster();
    }
    if (humans === 1) {
        if (!ffa.aloneSince) ffa.aloneSince = Date.now();
        if (!bots && Date.now() - ffa.aloneSince >= FFA_PUBLIC_BOT_WAIT) {
            ffaPushBot('normal');
        }
    } else {
        ffa.aloneSince = 0;
    }

    if (ffa.players.length < 2) {
        ffa.countdown = 0;
        const wait = Math.ceil((FFA_PUBLIC_BOT_WAIT - (Date.now() - ffa.aloneSince)) / 1000);
        publicNotice(`Waiting for more birds... (a bot joins in ${Math.max(1, wait)}s)`);
        return;
    }
    if (!ffa.countdown) ffa.countdown = FFA_PUBLIC_COUNTDOWN + 1;
    ffa.countdown -= 1;
    if (ffa.countdown <= 0) {
        ffa.countdown = 0;
        ffaStartRound();
    } else {
        publicNotice(`Next round in ${ffa.countdown}...`);
    }
}

function drawFFA(now) {
    juice.observe(ffa.players.map(p => ({ bird: p, isMe: p.id === ffa.myId })), eggs, match.phase === 'fight');
    drawSky(now, ffa.party);
    drawNests(false);
    ffa.players.filter(p => p.alive).forEach(p => {
        drawBird(p, p.name, p.id === ffa.myId, tagsOf(p.uid));
        if (p.frozen) {
            ctx.strokeStyle = 'rgba(120, 200, 255, 0.9)';
            ctx.lineWidth = 3;
            ctx.strokeRect(p.x - 3, p.y - 3, PLAYER_SIZE + 6, PLAYER_SIZE + 6);
        }
    });
    drawNests(true);
    drawEggs();

    if (simTick % 15 === 0) {
        ui.roomDisplay.textContent = `${ffa.public ? `Public FFA ${ffa.slot}` : `FFA ${ffa.code}`} · ${ffa.players.filter(p => p.alive).length} left`;
    }

    let big = '';
    let small = '';
    const elapsed = now - match.phaseTime;
    if (match.phase === 'intro') big = elapsed < ROUND_INTRO_TIME * 0.65 ? 'Free For All' : 'Fight!';
    else if (match.phase === 'fight' && elapsed < 500) big = 'Fight!';
    else if (match.phase === 'roundOver') {
        const winner = ffaPlayer(ffa.winnerId);
        big = winner ? `${winner.name} wins!` : 'Nobody wins!';
        small = 'Last bird standing';
        if (ffa.winSoundFor !== match.phaseTime) {
            ffa.winSoundFor = match.phaseTime;
            winner && winner.id === ffa.myId ? juice.sfx.win() : juice.sfx.lose();
        }
    }
    juice.bannerSound(big);
    if (!big) return;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(0, CANVAS_HEIGHT / 2 - 70, CANVAS_WIDTH, small ? 130 : 100);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#1a1a2e';
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 48px Arial';
    ctx.strokeText(big, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 20);
    ctx.fillText(big, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 20);
    if (small) {
        ctx.font = 'bold 22px Arial';
        ctx.lineWidth = 4;
        ctx.fillStyle = '#ffffff';
        ctx.strokeText(small, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 32);
        ctx.fillText(small, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 32);
    }
}

/* =====================================================================
   Drawing
   ===================================================================== */

function drawSky(now, party) {
    const img = skyImage;
    if (!party && img && img.complete && img.naturalWidth) {
        // Fill the whole arena without stretching: crop whatever sticks out, evenly
        const scale = Math.max(CANVAS_WIDTH / img.naturalWidth, CANVAS_HEIGHT / img.naturalHeight);
        const w = CANVAS_WIDTH / scale;
        const h = CANVAS_HEIGHT / scale;
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(img, (img.naturalWidth - w) / 2, (img.naturalHeight - h) / 2, w, h, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
        drawGround();
        return;
    }
    // Party Mode, or the picture hasn't loaded yet
    const sky = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
    if (party) {
        // Party Mode: colour-cycling sky and falling confetti
        const hue = (now / 20) % 360;
        sky.addColorStop(0, `hsl(${hue}, 80%, 60%)`);
        sky.addColorStop(1, `hsl(${(hue + 80) % 360}, 80%, 75%)`);
    } else {
        sky.addColorStop(0, '#5bb8f5');
        sky.addColorStop(1, '#c9ecff');
    }
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    drawClouds();
    if (party) {
        for (let i = 0; i < 40; i++) {
            const x = (i * 97 + Math.sin(now / 900 + i) * 30 + CANVAS_WIDTH) % CANVAS_WIDTH;
            const y = (now / (6 + (i % 5)) + i * 53) % CANVAS_HEIGHT;
            ctx.fillStyle = `hsl(${(i * 47) % 360}, 90%, 60%)`;
            ctx.fillRect(x, y, 6, 10);
        }
    }
    drawGround();
}

function draw(now) {
    juice.observe([{ bird: me(), isMe: true }, { bird: them(), isMe: false }], eggs, match.phase === 'fight');
    drawSky(now, roomPartyOn());
    drawNests(false);
    drawBird(player1, nameOf('p1'), isHost, tagsOf(uidOf('p1')));
    drawBird(player2, nameOf('p2'), !isHost, tagsOf(uidOf('p2')));
    drawNests(true);
    drawEggs();
    drawBanner(now);
}

// Nests sit on the floor where birds start. While the round is starting the
// front of the nest is drawn over the birds so they look like they're sitting in it.
function drawNests(inFront) {
    if (inFront && match.phase !== 'intro') return;
    const img = nestImage;
    if (!(img && img.complete && img.naturalWidth)) return;
    const scale = img.naturalWidth / 32;
    const h = NEST_WIDTH * NEST_SRC.h / NEST_SRC.w;
    ctx.imageSmoothingEnabled = false;
    for (const x of nests) {
        const left = x + PLAYER_SIZE / 2 - NEST_WIDTH / 2;
        if (inFront) {
            // Only the bottom half, so the bird's head and body still show
            ctx.drawImage(img, NEST_SRC.x * scale, (NEST_SRC.y + NEST_SRC.h / 2) * scale,
                NEST_SRC.w * scale, (NEST_SRC.h / 2) * scale, left, FLOOR_Y - h / 2 + 4, NEST_WIDTH, h / 2);
        } else {
            ctx.drawImage(img, NEST_SRC.x * scale, NEST_SRC.y * scale, NEST_SRC.w * scale, NEST_SRC.h * scale,
                left, FLOOR_Y - h + 4, NEST_WIDTH, h);
        }
    }
}

function drawEggs() {
    const img = eggImage;
    const ready = img && img.complete && img.naturalWidth;
    const scale = ready ? img.naturalWidth / 32 : 1;
    const w = EGG_SIZE * EGG_SRC.w / EGG_SRC.h;
    for (const egg of eggs) {
        ctx.save();
        ctx.translate(egg.x + EGG_SIZE / 2, egg.y + EGG_SIZE / 2);
        ctx.rotate(egg.dir * egg.traveled / 25); // tumbles as it flies
        if (ready) {
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(img, EGG_SRC.x * scale, EGG_SRC.y * scale, EGG_SRC.w * scale, EGG_SRC.h * scale,
                -w / 2, -EGG_SIZE / 2, w, EGG_SIZE);
        } else {
            ctx.fillStyle = '#fff6dc';
            ctx.beginPath();
            ctx.ellipse(0, 0, w / 2, EGG_SIZE / 2, 0, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }
}

function drawClouds() {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    const time = Date.now() * 0.0001;
    for (let i = 0; i < 5; i++) {
        const x = ((time * 20 + i * 200) % (CANVAS_WIDTH + 100)) - 50;
        const y = 50 + i * 70;
        ctx.beginPath();
        ctx.arc(x, y, 30, 0, Math.PI * 2);
        ctx.arc(x + 25, y, 35, 0, Math.PI * 2);
        ctx.arc(x + 50, y, 30, 0, Math.PI * 2);
        ctx.fill();
    }
}

function drawGround() {
    const img = groundImage;
    const ready = img && img.complete && img.naturalWidth;
    ctx.imageSmoothingEnabled = false;

    for (const p of PLATFORMS) {
        if (ready) {
            // Skip the transparent top of ground.png so the grass sits exactly on p.y
            const srcY = img.naturalHeight * GROUND_TOP_CROP / 100;
            const srcH = img.naturalHeight - srcY;
            const tile = p.h * (img.naturalWidth / srcH); // keep the tile's aspect ratio
            for (let tx = p.x; tx < p.x + p.w; tx += tile) {
                const w = Math.min(tile, p.x + p.w - tx);
                ctx.drawImage(img, 0, srcY, img.naturalWidth * (w / tile), srcH, tx, p.y, w, p.h);
            }
        } else {
            ctx.fillStyle = '#8B5A2B';
            ctx.fillRect(p.x, p.y, p.w, p.h);
            ctx.fillStyle = '#2E9E3E';
            ctx.fillRect(p.x, p.y, p.w, 4);
        }
    }
}

function drawBird(player, name, isMe, tags = []) {
    const { x, y, character, facing, attacking, blocking, health } = player;
    const bird = BIRDS[character] || BIRDS.chicken;
    const frames = sprites[character] || sprites.chicken;

    // In the air: loop the flying frames (if this bird has them)
    const flying = Math.abs(player.vy) > 0.01;
    let sprite = frames.idle;
    if (flying && frames.fly.length) {
        sprite = frames.fly[Math.floor(simTick / FLY_FRAME_TICKS) % frames.fly.length];
    }

    ctx.save();
    // After this, "forward" (the way the bird faces) is always +x
    if (facing === -1) {
        ctx.translate(x + PLAYER_SIZE, y);
        ctx.scale(-1, 1);
    } else {
        ctx.translate(x, y);
    }
    // The art faces left (-x), so mirror it to face forward
    ctx.save();
    ctx.translate(PLAYER_SIZE, 0);
    ctx.scale(-1, 1);
    if (sprite && sprite.complete && sprite.naturalWidth) {
        ctx.imageSmoothingEnabled = !bird.pixelArt;
        ctx.drawImage(sprite, 0, 0, PLAYER_SIZE, PLAYER_SIZE);
    }
    ctx.restore();
    if (!(sprite && sprite.complete && sprite.naturalWidth)) {
        ctx.fillStyle = '#FFD700';
        ctx.fillRect(0, 0, PLAYER_SIZE, PLAYER_SIZE);
    }

    if (blocking) {
        ctx.fillStyle = 'rgba(80, 170, 255, 0.4)';
        ctx.strokeStyle = '#3fa9f5';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(PLAYER_SIZE / 2, PLAYER_SIZE / 2, PLAYER_SIZE * 0.62, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
    }
    ctx.restore();

    // Name tag
    ctx.font = 'bold 13px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.8)';
    ctx.fillStyle = isMe ? '#ffd23f' : '#ffffff';
    ctx.strokeText(name, x + PLAYER_SIZE / 2, y - 14);
    ctx.fillText(name, x + PLAYER_SIZE / 2, y - 14);

    // Owner / CoOwner / Tester tags above the name
    if (tags.length) {
        const text = tags.join(' · ');
        ctx.font = 'bold 11px Arial';
        ctx.fillStyle = TAG_COLORS[tags[0]] || '#ffffff';
        ctx.strokeText(text, x + PLAYER_SIZE / 2, y - 29);
        ctx.fillText(text, x + PLAYER_SIZE / 2, y - 29);
    }

    // Health bar
    const barY = y - 10;
    const pct = Math.max(0, health) / MAX_HEALTH;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(x, barY, PLAYER_SIZE, 6);
    ctx.fillStyle = pct > 0.5 ? '#4CAF50' : pct > 0.2 ? '#FFC107' : '#F44336';
    ctx.fillRect(x, barY, PLAYER_SIZE * pct, 6);
}

function drawBanner(now) {
    let big = '';
    let small = '';
    const elapsed = now - match.phaseTime;

    if (match.phase === 'intro') {
        big = elapsed < ROUND_INTRO_TIME * 0.65 ? `Round ${match.round}` : 'Fight!';
        small = match.round === 3 ? 'Final round' : '';
    } else if (match.phase === 'fight' && elapsed < 500) {
        big = 'Fight!';
    } else if (match.phase === 'roundOver' || match.phase === 'matchOver') {
        if (!match.roundWinner) return; // opponent left; popup handles it
        big = 'K.O.!';
        small = `${nameOf(match.roundWinner)} wins the round`;
        if (match.phase === 'matchOver') small = `${nameOf(match.roundWinner)} wins the match`;
    }
    juice.bannerSound(big);
    if (!big) return;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(0, CANVAS_HEIGHT / 2 - 70, CANVAS_WIDTH, small ? 130 : 100);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#1a1a2e';
    ctx.fillStyle = big === 'K.O.!' ? '#ff5a5f' : '#ffd23f';
    ctx.font = 'bold 56px Arial';
    ctx.strokeText(big, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 20);
    ctx.fillText(big, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 20);

    if (small) {
        ctx.font = 'bold 22px Arial';
        ctx.lineWidth = 4;
        ctx.fillStyle = '#ffffff';
        ctx.strokeText(small, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 32);
        ctx.fillText(small, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 32);
    }
}

function showStatus(message, type) {
    ui.connectionStatus.textContent = message;
    ui.connectionStatus.className = 'status ' + (type || '');
    ui.connectionStatus.hidden = !message;
}

