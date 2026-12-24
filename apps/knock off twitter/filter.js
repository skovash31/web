// The cuss word filter for notes and messages. It runs here for a quick answer and again on
// the server (chatter_cussing in supabase-setup.sql), so it can't be skipped.
// After changing the words: run `npm run filter`, then run supabase-setup.sql in Supabase again.

// Blocked anywhere, even inside a longer word.
const ANYWHERE = 'fuck phuck fcuk bitch biatch asshole arsehole faggot bullshit dumbass jackass badass cocksuck dickhead goddamn'.split(' ');
// Blocked with common endings (shitty, pissed, wanker).
const ENDINGS = 'shit piss wank'.split(' ');
// Blocked as a whole word or a plural only, so "class", "cocky", "hello" and "Scunthorpe" are fine.
const WHOLE = ('ass arse hell damn damned damnit dammit crap crappy fuk fck fuker fuking dick cock cunt twat tits titties cum cumming pussy pussies ' +
  'slut slutty whore bastard bollocks fag nigger nigga retard retarded tranny kike spic chink').split(' ');

// Look-alikes: sh1t, @ss, f*ck. Short words skip the numbers so "A55" is fine.
const LOOKS = { a: 'a@4*', e: 'e3*', i: 'i1!|*', o: 'o0*', u: 'u*', s: 's$5' };
const letters = word => [...word].map(c => `[${word.length < 4 ? (LOOKS[c] ?? c).replace(/\d/g, '') : LOOKS[c] ?? c}]+`);
const joined = words => `(${words.map(w => letters(w).join('')).join('|')})`;
const spaced = words => `(${words.map(w => letters(w).join('[^a-z0-9]{1,3}')).join('|')})`; // f u c k, f.u.c.k

// Kept to syntax that means the same in JavaScript and Postgres.
export const PATTERN = [
  joined(ANYWHERE),
  `(?<![a-z])${joined(ENDINGS)}(s|e|ed|er|ers|ing|in|y|ty|ted|ter|ting|tin|head|heads|hole|holes|show|post|face|bag)?(?![a-z])`,
  `(?<![a-z])${joined(WHOLE)}(s|es)?(?![a-z])`,
  `(?<![a-z])${spaced([...ANYWHERE, ...ENDINGS, ...WHOLE])}(?![a-z])`,
].join('|');
export const LOOKALIKE = ['аеорсхуікт', 'aeopcxyikt']; // Cyrillic letters that look like ours

const re = new RegExp(PATTERN);
export function cussing(text) {
  const plain = String(text ?? '').normalize('NFKD').toLowerCase()
    .replace(/[\u0300-\u036f\u00ad\u200b-\u200f\u2060\ufeff]/g, '')
    .replace(/[а-яі]/g, c => LOOKALIKE[1][LOOKALIKE[0].indexOf(c)] ?? c);
  return re.test(plain);
}
