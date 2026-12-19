'use strict';

import {
    get,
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
    update,
    updateProfile
} from "../accounts/firebase.js";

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
const GROUND_TOP_CROP = 75; // ground.png is 100x100 and the grass starts ~75px down (top is transparent)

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
const ATTACK_RANGE = 65;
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
const MAX_JUMP_RISE = (JUMP_FORCE * JUMP_FORCE) / (2 * GRAVITY) + 20;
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

// Admin accounts and their tags. The database rules check these same emails,
// so editing this file can open the panel but can't make it work for anyone else.
const STAFF = {
    'jrfdude14@gmail.com': 'Owner',
    'gabrielkovash7@gmail.com': 'CoOwner'
};
const TAG_COLORS = { Owner: '#ffb400', CoOwner: '#7fb2ff', Tester: '#5ee08a' };
const TESTER_USERNAME = 'tester'; // this @name always gets a Tester tag (can't be turned off)

// Practice bots. Higher levels think faster, attack and block more, wander less.
const BOT_LEVELS = {
    easy:   { label: 'Easy',   thinkTicks: 30, attackChance: 0.03, blockChance: 0.10, wander: 0.35, jumpChance: 0.10 },
    normal: { label: 'Normal', thinkTicks: 16, attackChance: 0.08, blockChance: 0.30, wander: 0.15, jumpChance: 0.10 },
    hard:   { label: 'Hard',   thinkTicks: 8,  attackChance: 0.20, blockChance: 0.55, wander: 0.05, jumpChance: 0.15 }
};
const PUBLIC_ROOM_SLOTS = 10;
const JOIN_TIMEOUT = 6000;

// Profile (shared with ../mainpage.html)
const ACCOUNT_KEY = 'birdQuestXAccount';
const NAME_KEY = 'birdQuestXName';
const NAME_MAX = 16;
const USERNAME_PATTERN = /^[a-z0-9_]{3,16}$/;
const FRIEND_CODE_LENGTH = 6;
const FRIEND_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/; // same letters as room codes: no 0/O/1/I

const ASSETS = '../BQX assets/';
const BIRD_KEY = 'birdQuestXBird';
const AVATAR_KEY = 'birdQuestXAvatar';    // also read by ../mainpage.html
const AVATAR_SIZE = 96;                   // pictures are shrunk to 96x96
const AVATAR_MAX = 60000;                 // max characters of a saved picture
const AVATAR_PATTERN = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const DEFAULT_AVATAR = ASSETS + 'Game Assets/Birds/Chicken/Chicken Idle.png';

// Every playable bird. All the art faces LEFT; the game flips it to face right.
// "fly" frames play in a loop while the bird is in the air.
const BIRDS = {
    chicken: {
        name: 'Chicken',
        idle: 'Game Assets/Birds/Chicken/Chicken Idle.png',
        fly: ['Game Assets/Birds/Chicken/Chicken Fly 1.png', 'Game Assets/Birds/Chicken/Chicken Fly 2.png'],
        pixelArt: true
    },
    rooster: {
        name: 'Rooster',
        idle: 'Game Assets/Birds/Rooster/Rooster Idle.png',
        fly: [],
        pixelArt: true
    },
    quail: {
        name: 'Quail',
        idle: 'Game Assets/Birds/Quail/Quail Idle.png',
        fly: [],
        pixelArt: false
    }
};
const FLY_FRAME_TICKS = 6; // switch flying frame 10 times a second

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
const botState = { level: 'normal', nextThink: 0, plan: { dir: 0, jump: false, drop: false }, blockUntil: 0, lastSwingSeen: 0 };
let opponentUid = null;   // set once the opponent proved their account

// Who's on the other end of the connection, before the match starts
const peerInfo = { hello: false, verified: false, uid: null, challenge: null, proofTimer: null };

let loopRunning = false;
let simTick = 0;          // fixed steps since the match started
let stepAccumulator = 0;
let lastFrameTime = 0;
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
let groundImage = null;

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
        hasHitThisSwing: false,
        keys: { w: false, a: false, s: false, d: false }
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
        'match-over', 'match-result', 'match-score', 'rematch-status',
        'rematch-btn', 'new-opponent-btn', 'menu-btn', 'main-music', 'mode-note',
        'random-match-btn', 'create-room-btn', 'join-code-btn',
        'admin-panel', 'admin-stats', 'admin-find-form', 'admin-find-input', 'admin-status',
        'admin-found', 'admin-banned', 'admin-players', 'user-badge-tag', 'admin-tag-toggle', 'admin-tag-name',
        'bot-level'
    ].forEach(id => {
        ui[id.replace(/-(\w)/g, (_, c) => c.toUpperCase())] = document.getElementById(id);
    });

    Object.entries(BIRDS).forEach(([id, bird]) => {
        sprites[id] = { idle: loadImage(bird.idle), fly: bird.fly.map(loadImage) };
    });
    groundImage = loadImage('Game Assets/ground.png');

    // Matchmaking waits until we know whether this player has an account
    [ui.randomMatchBtn, ui.createRoomBtn, ui.joinCodeBtn].forEach(b => { b.disabled = true; });

    setupProfile();
    setupFriends();
    setupAdminPanel();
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
    ui.profileScreen.hidden = name !== 'profile';
    ui.nameScreen.hidden = name !== 'name';
    ui.menuScreen.hidden = name !== 'menu';
    ui.gameScreen.hidden = name !== 'game';
    ui.userBadge.hidden = name === 'game';
}

function currentScreen() {
    if (!ui.gameScreen.hidden) return 'game';
    if (!ui.menuScreen.hidden) return 'menu';
    if (!ui.nameScreen.hidden) return 'name';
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

function openProfileScreen() {
    const screen = currentScreen();
    if (screen === 'game' || screen === 'name') return;
    screenBeforeProfile = screen;
    pendingAvatar = null;
    ui.avatarPreview.src = avatarSrc(myAvatar);
    ui.usernameInput.value = myName;
    ui.handleInput.value = myHandle;
    setUsernameStatus('', '');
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

function createRoom() {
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

function staffRole(user = signedInUser) {
    if (!user || !user.emailVerified) return null;
    return STAFF[String(user.email || '').toLowerCase()] || null;
}

function isAdmin(user = signedInUser) {
    return !!staffRole(user);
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
    window.addEventListener('keydown', (e) => {
        if (e.key !== '\\' || e.repeat || isTyping(e)) return;
        if (!isAdmin()) return;
        e.preventDefault();
        if (ui.adminPanel.hidden) openAdminPanel();
        else closeAdminPanel();
    });
    document.getElementById('admin-close-btn').addEventListener('click', closeAdminPanel);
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

function handleConnection(conn) {
    connection = conn;

    conn.on('open', () => {
        if (connection !== conn) return;
        showStatus('Connected! Getting ready...', 'success');
        resetPeerInfo();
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
        if (connection === conn && match.phase === 'idle') showStatus('Connection failed', 'error');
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

async function proveMyAccount(challenge) {
    if (!signedInUser || typeof challenge !== 'string' || !/^[0-9a-f]{32}$/.test(challenge)) return;
    const conn = connection;
    try {
        await set(ref(database, `matchProofs/${signedInUser.uid}`), challenge);
        if (connection === conn) send({ type: 'proved' });
    } catch (error) {
        console.error('Could not prove account:', error);
        showStatus('Could not confirm your account. Publish the Firebase database rules, then try again.', 'error');
    }
}

async function confirmOpponentAccount() {
    if (!peerInfo.challenge || peerInfo.verified) return;
    const conn = connection;
    try {
        const proof = (await get(ref(database, `matchProofs/${peerInfo.uid}`))).val();
        if (connection !== conn) return;
        if (proof !== peerInfo.challenge) {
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

        case 'state':
            if (match.phase === 'idle' || data.match !== matchNo || data.round !== match.round) break;
            if (!acceptOpponentState(data)) break;
            opponent.x = data.x;
            opponent.y = data.y;
            opponent.vy = Number.isFinite(data.vy) ? data.vy : 0;
            opponent.facing = data.facing === -1 ? -1 : 1;
            opponent.attacking = !!data.attacking && data.tick - guard.swingTick <= ATTACK_TICKS + 1;
            opponent.blocking = !!data.blocking;
            if (opponent.blocking) guard.oppBlockedAt = performance.now();
            // Health is NOT taken from the opponent: both games count it from checked hits
            break;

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
    }
}

/* =====================================================================
   Match flow: best of 3, rematch, new opponent
   ===================================================================== */

function startMatch() {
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

    matchNo++;
    simTick = 0;
    stepAccumulator = 0;
    lastFrameTime = performance.now();
    guard.strikes = 0;
    guard.tickBase = null;
    guard.swing = 0;
    guard.swingTick = -9999;
    guard.hitSwings.clear();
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

    if (!loopRunning) {
        loopRunning = true;
        requestAnimationFrame(gameLoop);
    }
}

function resetPlayer(player, x, facing) {
    // Attack counters carry over between rounds so old attacks can't be replayed
    const { character, keys, swing, swingTick } = player;
    Object.assign(player, makePlayer(x, facing), { character, keys, swing, swingTick });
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
    stopMatch();
    randomMatchActive = false;
    closeNetwork();
    resetLobbyUi();
    showScreen('menu');
}

function stopMatch() {
    botMatch = false;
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
    renderPips(ui.hudP1Pips, match.score.p1);
    renderPips(ui.hudP2Pips, match.score.p2);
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

        if (match.phase === 'idle') return;
        if (moveKeys[key]) me().keys[key] = true;
        if (key === 'j' && !e.repeat) tryAttack(me());
        if (key === 'k') me().blocking = true;
    });

    window.addEventListener('keyup', (e) => {
        const key = e.key.toLowerCase();
        if (moveKeys[key]) me().keys[key] = false;
        if (key === 'k') me().blocking = false;
    });

    // Don't get stuck walking if the window loses focus
    window.addEventListener('blur', () => {
        const p = me();
        Object.keys(p.keys).forEach(k => { p.keys[k] = false; });
        p.blocking = false;
    });
}

// Left click = attack, right click (held) = block
function setupMouseCombat() {
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    canvas.addEventListener('mousedown', (e) => {
        if (e.button === 0) tryAttack(me());
        else if (e.button === 2) me().blocking = true;
    });

    window.addEventListener('mouseup', (e) => {
        if (e.button === 2) me().blocking = false;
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
        bindHold(button, () => { me().keys[key] = true; }, () => { me().keys[key] = false; });
    });

    bindHold(document.getElementById('attack-btn'), () => tryAttack(me()), () => {});
    bindHold(document.getElementById('block-btn'),
        () => { me().blocking = true; },
        () => { me().blocking = false; });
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
    player.attackReadyTick = simTick + COOLDOWN_TICKS;
    player.hasHitThisSwing = false;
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
    player.vx = dir * MOVE_SPEED;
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
    player.vy = Math.min(player.vy + GRAVITY, MAX_FALL_SPEED);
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

function checkAttackHit(attacker, target) {
    if (!attacker.attacking || attacker.hasHitThisSwing || match.phase !== 'fight') return;

    const dx = target.x - attacker.x;
    const dy = target.y - attacker.y;
    const inFront = dx * attacker.facing >= -PLAYER_SIZE / 4; // only hit what you're facing

    if (Math.hypot(dx, dy) <= ATTACK_RANGE && inFront) {
        attacker.hasHitThisSwing = true;
        if (botMatch) {
            // Offline practice: no one to check with, apply the hit right here
            const damage = target.blocking ? Math.round(ATTACK_DAMAGE * BLOCK_DAMAGE_MULTIPLIER) : ATTACK_DAMAGE;
            target.health = Math.max(0, target.health - damage);
            return;
        }
        // Send where we are first so the other game can check the hit was possible.
        // Damage is never sent: the other game uses its own numbers.
        sendState(attacker);
        send({ type: 'hit', match: matchNo, round: match.round, swing: attacker.swing });
        guard.pendingHits.set(attacker.swing, performance.now());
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
    if (dx > MOVE_SPEED * steps + PLAYER_SIZE + 2 ||
        -dy > JUMP_FORCE * steps + 4 ||
        dy > MAX_FALL_SPEED * steps + PLAYER_SIZE + 2) {
        addStrikes(3, 'moved too far too fast');
        return false;
    }

    // Flying: you can't keep going up without landing on something first
    let rise = guard.rise;
    if (isNearGround(d.x, d.y)) rise = 0;
    else if (dy < 0) rise -= dy;
    if (rise > MAX_JUMP_RISE) {
        addStrikes(3, 'flew higher than a jump can go');
        return false;
    }

    // Attack speed: a new attack has to wait for the cooldown
    let swingTick = guard.swingTick;
    if (d.swing !== guard.swing) {
        const startedInGap = d.swingTick <= d.tick && (last.tick === null || d.swingTick >= last.tick - 1);
        if (d.swing !== guard.swing + 1 || !startedInGap ||
            d.swingTick - guard.swingTick < COOLDOWN_TICKS - 1) {
            addStrikes(3, 'attacked faster than the cooldown allows');
            return false;
        }
        swingTick = d.swingTick;
    } else if (d.swingTick !== guard.swingTick) {
        addStrikes(2, 'rewrote an old attack');
        return false;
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
    const opponent = them();

    // The host's "Fight!" can start a moment before ours, so allow a little early
    const fighting = match.phase === 'fight' ||
        (match.phase === 'intro' && performance.now() - match.phaseTime > ROUND_INTRO_TIME - 500);
    if (!fighting || mine.health <= 0) return reply(0, 'notFighting');

    if (d.swing !== guard.swing || guard.hitSwings.has(d.swing)) {
        addStrikes(2, 'hit with an attack that was not made');
        return reply(0, 'badSwing');
    }
    const last = guard.last;
    if (last.tick === null || last.tick - guard.swingTick > ATTACK_TICKS + 2) {
        addStrikes(2, 'hit after the attack had ended');
        return reply(0, 'tooLate');
    }

    // Lag allowance: we were in reach at some point in the last second
    const facing = opponent.facing;
    const inReach = guard.myHistory.some(p => {
        const dx = p.x - last.x;
        const dy = p.y - last.y;
        return Math.hypot(dx, dy) <= ATTACK_RANGE + 12 && dx * facing >= -PLAYER_SIZE / 4 - 6;
    });
    if (!inReach) {
        addStrikes(2, 'hit from out of reach');
        return reply(0, 'outOfRange');
    }

    guard.hitSwings.add(d.swing);
    const damage = mine.blocking ? Math.round(ATTACK_DAMAGE * BLOCK_DAMAGE_MULTIPLIER) : ATTACK_DAMAGE;
    mine.health = Math.max(0, mine.health - damage);
    reply(damage, 'ok');
}

// The opponent answered one of our hits
function handleHitResult(d) {
    if (d.match !== matchNo || d.round !== match.round) return;
    if (!guard.pendingHits.has(d.swing)) return;
    guard.pendingHits.delete(d.swing);

    const blockedDamage = Math.round(ATTACK_DAMAGE * BLOCK_DAMAGE_MULTIPLIER);
    if (d.damage === 0) {
        if (match.phase === 'fight') addStrikes(d.reason === 'notFighting' ? 1 : 2, 'refused a hit');
        return;
    }
    if (d.damage === blockedDamage) {
        // They say they blocked: we must have seen their shield recently
        if (performance.now() - guard.oppBlockedAt > 600) addStrikes(2, 'claimed a block without blocking');
    } else if (d.damage !== ATTACK_DAMAGE) {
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

function gameLoop() {
    if (match.phase === 'idle') {
        loopRunning = false;
        return;
    }

    const now = performance.now();
    stepAccumulator += now - lastFrameTime;
    lastFrameTime = now;

    let steps = 0;
    while (stepAccumulator >= STEP_MS && steps < MAX_STEPS_PER_FRAME) {
        step(now);
        stepAccumulator -= STEP_MS;
        steps++;
    }
    if (steps === MAX_STEPS_PER_FRAME) stepAccumulator = 0; // tab was asleep: don't fast-forward

    draw(now);
    requestAnimationFrame(gameLoop);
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
        checkAttackHit(opponent, mine);
    }

    guard.myHistory.push({ x: mine.x, y: mine.y });
    if (guard.myHistory.length > HISTORY_TICKS) guard.myHistory.shift();

    checkAttackHit(mine, opponent);
    if (simTick % STATE_SEND_EVERY === 0) sendState(mine);
    runCheatChecks(now);
}

/* =====================================================================
   Practice bots
   ===================================================================== */

function startBotMatch() {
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
function botThink(bot, target) {
    const level = BOT_LEVELS[botState.level];
    const plan = botState.plan;
    const dx = target.x - bot.x;
    const dy = target.y - bot.y;
    const dist = Math.hypot(dx, dy);

    // Make a new plan every so often (slower bots think less often)
    if (simTick >= botState.nextThink) {
        botState.nextThink = simTick + level.thinkTicks + Math.floor(Math.random() * level.thinkTicks);
        plan.dir = Math.abs(dx) > ATTACK_RANGE - 20 ? Math.sign(dx) : 0;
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
    if (target.swing !== botState.lastSwingSeen) {
        botState.lastSwingSeen = target.swing;
        if (target.attacking && dist < ATTACK_RANGE + 30 && Math.random() < level.blockChance) {
            botState.blockUntil = simTick + 20;
        }
    }
    bot.blocking = simTick < botState.blockUntil;

    // Attack when you're in reach and in front
    const facingTarget = dx * bot.facing >= -PLAYER_SIZE / 4;
    if (!bot.blocking && dist <= ATTACK_RANGE - 5 && facingTarget && Math.random() < level.attackChance) {
        tryAttack(bot);
    }
}

/* =====================================================================
   Drawing
   ===================================================================== */

function draw(now) {
    const sky = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
    sky.addColorStop(0, '#5bb8f5');
    sky.addColorStop(1, '#c9ecff');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    drawClouds();
    drawGround();
    drawBird(player1, nameOf('p1'), isHost, tagsOf(uidOf('p1')));
    drawBird(player2, nameOf('p2'), !isHost, tagsOf(uidOf('p2')));
    drawBanner(now);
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

    // Attack swipe in front of the bird
    if (attacking) {
        ctx.fillStyle = 'rgba(255, 60, 60, 0.85)';
        ctx.beginPath();
        ctx.moveTo(PLAYER_SIZE, PLAYER_SIZE * 0.15);
        ctx.lineTo(PLAYER_SIZE + 22, PLAYER_SIZE * 0.5);
        ctx.lineTo(PLAYER_SIZE, PLAYER_SIZE * 0.85);
        ctx.closePath();
        ctx.fill();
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
