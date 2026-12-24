// Sample people and notes, added the first time someone opens the app in a browser.
export function samples(s) {
  const start = Date.now();
  const ago = minutes => start - Math.round(minutes * 60e3);
  const people = {};
  for (const [handle, name, bio] of [
    ['odalys', 'Odalys Venn', 'Repairs radios. Collects static.'],
    ['tomasz_b', 'Tomasz Birk', 'Night-shift baker, morning-shift sleeper.'],
    ['junip', 'Juniper Okoro', 'Making small games about large feelings.'],
    ['halden', 'Halden Reyes', 'Maps, trains, and maps of trains.'],
    ['priyaw', 'Priya Wren', 'Backend by day, balcony tomatoes by evening.'],
  ]) people[handle] = s.createUser({ handle, name, bio, sample: true, at: ago(60 * 24 * 40) }).id;

  const notes = [
    [2800, 'halden', 'Took the slow train on purpose. Four extra hours, eleven extra bridges. #trains'],
    [2300, 'priyaw', 'Deleted 900 lines today and everything still works. Slightly worried about what they were for. #coding'],
    [1900, 'odalys', 'Someone left a 1962 shortwave on my step with a note that just says "sorry". It hums in B flat. #radio'],
    [1500, 'junip', 'My game now has a pause menu, which means it is legally a real game. #gamedev'],
    [1100, 'tomasz_b', 'Bread report: the rye was stubborn, the brioche was smug, the sourdough refused to comment. #baking'],
    [700, 'halden', 'Every transit map is a small, confident lie and I love them all. #trains #maps'],
    [420, 'priyaw', 'The balcony has produced one (1) tomato. Harvest festival is at six.'],
    [200, 'junip', 'Playtester spent twenty minutes petting the background dog. The dog is now the main character. #gamedev'],
    [75, 'odalys', 'Fixed the shortwave. First thing it picked up was a weather report for somewhere sunny. #radio'],
    [12, 'tomasz_b', 'Ovens on. City asleep. Best hour of the day. #baking'],
  ];
  const ids = notes.map(([m, who, body]) => s.createPost(people[who], body, null, ago(m)).id);
  const dog = s.createPost(people.odalys, 'Does the dog have a name yet?', ids[7], ago(180)).id;
  s.createPost(people.junip, '@odalys accepting applications. Current favorite is Static.', dog, ago(170));
  s.createPost(people.tomasz_b, 'I will trade you a loaf for half of it.', ids[6], ago(400));
  s.createPost(people.halden, 'They were load-bearing comments.', ids[1], ago(2200));

  const names = Object.values(people);
  let m = 160;
  ids.forEach((id, i) => names.forEach((uid, j) => {
    if ((i * 3 + j * 2) % 5 < 2 && uid !== people[notes[i][1]]) s.mark('likes', uid, id, true, ago(m -= 1));
  }));
  s.mark('echoes', people.priyaw, ids[7], true, ago(100));
  s.mark('echoes', people.junip, ids[2], true, ago(90));
  names.forEach((a, i) => names.forEach((b, j) => { if (a !== b && (i + j) % 3) s.follow(a, b, true, ago(5000 + i * 10 + j)); }));
}
