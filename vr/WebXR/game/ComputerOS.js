// What the in-game computer does, separate from how it looks. press(key) in, screen() out.
export const KEY_ROWS = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
export const PAGES = ['ROOM', 'MODE', 'VOICE', 'NAME', 'COLOR', 'TURN'];
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O, they look like digits

export class ComputerOS {
  /** app: { net, voice, settings: {name, color, turn, turnAmount, mode}, save() } */
  constructor(app) { this.app = app; this.page = 'ROOM'; this.typed = ''; this.channel = 0; this.note = ''; }

  press(key) {
    const { net, voice, settings } = this.app;
    if (PAGES.includes(key)) { this.page = key; this.typed = ''; this.note = ''; return; }
    const char = key.length === 1;
    this.note = '';
    switch (this.page) {
      case 'ROOM':
        if (char) this.typed = (this.typed + key).slice(0, 10);
        else if (key === 'DEL') this.typed = this.typed.slice(0, -1);
        else if (key === 'ENTER') { if (this.typed) { net.join(this.typed); this.typed = ''; } else this.note = 'TYPE A CODE FIRST'; }
        else if (key === 'OPT1') net.joinPublic();
        else if (key === 'OPT2') net.join(randomCode());
        else if (key === 'OPT3') net.leave();
        break;
      case 'MODE': {
        const mode = { OPT1: 'casual', OPT2: 'tag', OPT3: 'monster' }[key];
        if (key === 'G') { settings.gore = !settings.gore; this.app.save(); }
        if (!mode) break;
        settings.mode = mode; this.app.save();
        // public players move to that mode's own lobby; a private room keeps the mode it was made with
        if (net.state !== 'offline' && net.isPublic) { if (net.mode !== mode) net.joinPublic(mode); }
        else this.note = `NEXT ROOM WILL BE ${mode.toUpperCase()}`;
        break;
      }
      case 'VOICE':
        if (key === 'OPT1') voice.setMic(!voice.micOn);
        else if (key === 'OPT2') voice.setHear(!voice.hear);
        else if (/^[1-9]$/.test(key)) { const p = [...net.players.values()][key - 1]; if (p) voice.toggleMute(p.uid); }
        break;
      case 'NAME':
        if (char) this.typed = (this.typed + key).slice(0, 12);
        else if (key === 'DEL') this.typed = this.typed.slice(0, -1);
        else if (key === 'ENTER') { if (this.typed) { settings.name = this.typed; this.typed = ''; this.app.save(); this.note = 'NAME SAVED'; } else this.note = 'TYPE A NAME FIRST'; }
        break;
      case 'COLOR':
        if ('RGB'.includes(key)) this.channel = 'RGB'.indexOf(key);
        else if (/^OPT/.test(key)) this.channel = +key[3] - 1;
        else if (/^\d$/.test(key)) { settings.color[this.channel] = +key; this.channel = (this.channel + 1) % 3; this.app.save(); }
        break;
      case 'TURN':
        if (/^OPT/.test(key)) settings.turn = ['SNAP', 'SMOOTH', 'OFF'][+key[3] - 1];
        else if (/^[1-9]$/.test(key)) settings.turnAmount = +key;
        this.app.save();
    }
  }

  /** Lines of { text, tone } for the display; tone: title | text | dim | input | warn */
  screen() {
    const { net, voice, settings: s } = this.app, L = [], add = (text, tone = 'text') => L.push({ text, tone });
    if (this.page === 'ROOM') {
      add(net.state === 'online' ? `ROOM ${net.code}` : net.state === 'joining' ? `JOINING ${net.code}` : 'NOT IN A ROOM', 'title');
      add(net.state === 'online' ? `${net.count}/10 PLAYERS   ${net.isPublic ? 'PUBLIC' : 'PRIVATE'} ${net.mode.toUpperCase()}` : net.message || 'PLAYING ALONE', net.message ? 'warn' : 'text');
      add(`CODE: ${this.typed}_`, 'input');
      add('ENTER    JOIN OR CREATE THIS CODE', 'dim');
      add(`OPTION 1 PUBLIC ${s.mode.toUpperCase()} ROOM`, 'dim'); add(`OPTION 2 NEW PRIVATE ${s.mode.toUpperCase()} ROOM`, 'dim'); add('OPTION 3 LEAVE ROOM', 'dim');
    } else if (this.page === 'MODE') {
      add(`MODE ${s.mode.toUpperCase()}`, 'title');
      add(`${s.mode === 'casual' ? '>' : ' '} OPTION 1 CASUAL`, s.mode === 'casual' ? 'input' : 'text');       add(`${s.mode === 'tag' ? '>' : ' '} OPTION 2 TAG`, s.mode === 'tag' ? 'input' : 'text'); add('    4 OR MORE PLAYERS: INFECTION', 'dim');
      add(`${s.mode === 'monster' ? '>' : ' '} OPTION 3 BE THE MONSTER`, s.mode === 'monster' ? 'input' : 'text'); add('    GRIP WITH BOTH HANDS AND PULL', 'dim');
      add(`G BLOOD ${s.gore ? 'ON' : 'OFF'}`);
    } else if (this.page === 'VOICE') {
      add(`MIC ${voice.micOn ? 'ON' : 'OFF'}`, 'title');
      add(voice.error || `OPTION 1 MIC  OPTION 2 HEARING ${voice.hear ? 'ON' : 'OFF'}`, voice.error ? 'warn' : 'text');
      const all = [...net.players.values()].slice(0, 9).map((p, i) => `${i + 1} ${p.name}${voice.muted.has(p.uid) ? ' X' : ''}`.padEnd(18));
      add(all.length ? 'PRESS A NUMBER TO MUTE A PLAYER' : 'NOBODY ELSE IS HERE', 'dim');
      for (let i = 0; i < all.length; i += 2) add((all[i] + (all[i + 1] ?? '')).trimEnd());
    } else if (this.page === 'NAME') {
      add(`NAME ${s.name}`, 'title'); add('TYPE A NEW NAME AND PRESS ENTER'); add(`NEW NAME: ${this.typed}_`, 'input');
    } else if (this.page === 'COLOR') {
      add('COLOR', 'title');
      ['RED', 'GREEN', 'BLUE'].forEach((n, i) => add(`${i === this.channel ? '>' : ' '} ${n.padEnd(6)}${s.color[i]}  ${'#'.repeat(s.color[i])}${'.'.repeat(9 - s.color[i])}`, i === this.channel ? 'input' : 'text'));
      add('PRESS 0-9 TO SET. R, G, B TO PICK', 'dim');
    } else {
      add(`TURN ${s.turn}`, 'title'); add('USES THE RIGHT STICK');
      add(s.turn === 'OFF' ? 'STICK TURNING IS OFF' : s.turn === 'SNAP' ? `STEP: ${snapDegrees(s)} DEGREES` : `SPEED: ${s.turnAmount}`, 'input');
      add('OPTION 1 SNAP', 'dim'); add('OPTION 2 SMOOTH', 'dim'); add('OPTION 3 OFF', 'dim'); add('PRESS 1-9 TO SET THE AMOUNT', 'dim');
    }
    if (this.note) add(this.note, 'warn');
    return L;
  }
}
export const snapDegrees = s => s.turnAmount * 10;
export function randomCode() {
  const r = crypto.getRandomValues(new Uint8Array(5)); // about 8 million codes
  return Array.from(r, v => LETTERS[v % LETTERS.length]).join('');
}
