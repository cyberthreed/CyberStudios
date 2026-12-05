'use strict';
// What happens when two pets bump into each other on the desktop. Byte and Neo are a couple ♡
const MEETINGS = Object.freeze({
  'byte+neo': [
    { byte: ['pet', 'my girlfriend ♡'], neo: ['pet', 'my Byte ♡'] },
    { byte: ['play', 'boop ♡'], neo: ['pet', 'mwah ♡'] },
    { byte: ['pet', 'i saved you a star ✧'], neo: ['play', 'for me?? ♡'] },
    { byte: ['play', 'dance with me ♫'], neo: ['play', 'always ♫'] },
  ],
  'byte+reggie': [
    { byte: ['play', 'hi Reggie! ✧'], reggie: ['pet', 'beard puff ♡'] },
    { byte: ['pet', 'can i have a worm?'], reggie: ['idle', 'no 🪱'] },
    { byte: ['play', 'race you! ✧'], reggie: ['play', 'slow and steady ☀'] },
  ],
  'neo+reggie': [
    { neo: ['play', 'dragon friend ✧'], reggie: ['pet', '*slow blink* ♡'] },
    { neo: ['pet', 'cute beard ♡'], reggie: ['pet', 'i know ☀'] },
    { neo: ['play', 'wanna hear my song? ♫'], reggie: ['idle', '*head bob* ♫'] },
  ],
});
const pairKey = (a, b) => [a, b].sort().join('+');
/** Returns { [id]: { mode, text } } for both pets, or null if they don't have a meeting written. */
function meet(a, b, random = Math.random) {
  const options = MEETINGS[pairKey(a, b)];
  if (!options) return null;
  const pick = options[Math.floor(random() * options.length) % options.length];
  return { [a]: { mode: pick[a][0], text: pick[a][1] }, [b]: { mode: pick[b][0], text: pick[b][1] } };
}
/** Who a pet likes to wander over to. Byte and Neo look for each other first. */
function favorite(id, others, random = Math.random) {
  if (!others.length) return null;
  const partner = { byte: 'neo', neo: 'byte' }[id];
  if (partner && others.includes(partner) && random() < 0.7) return partner;
  return others[Math.floor(random() * others.length) % others.length];
}
module.exports = { MEETINGS, meet, favorite, pairKey };
