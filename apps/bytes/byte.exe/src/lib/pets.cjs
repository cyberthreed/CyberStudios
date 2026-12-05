'use strict';
// The companions Byte.exe can host. Byte is the original; more friends share the same 24-frame sheet format.
const { SAYINGS, EVENTS } = require('./care.cjs');
const PETS = Object.freeze({
  byte: { name: 'Byte', manifest: 'sprites.json', sayings: Object.freeze([...SAYINGS, 'thinking about Neo ♡', 'my girlfriend has the best headphones ♫']), events: EVENTS,
    bubbles: { pet: 'purrr ♡', feed: 'nom nom…', play: 'a little magic ✧', sleep: 'z z z', walk: '', idle: '' }, kind: 'cat',
    toy: { icon: '✦', word: 'star', plural: 'stars', caught: 'caught a little wish! ✧' },
    speech: { idle: 'hello again ✧', walk: 'a tiny adventure ✧', sleep: 'dreaming of starlight ☾', pet: 'purrr… thank you ♡', feed: 'a snack? for me? ✿', play: 'catch a little magic ✧' } },
  reggie: { name: 'Reggie', manifest: 'reggie.json', kind: 'bearded dragon',
    sayings: Object.freeze(['warm rock, warm heart ☀', 'did someone say worms? 🪱', '*slow blink* that means i love you ♡',
      'beard status: puffed ✦', 'basking in your company ☀', 'tiny dragon, big feelings ♡']),
    events: Object.freeze({
      hello: ['A new little chapter for Reggie.', 'Reggie found the warmest spot on your desktop.'],
      pet: ['A few gentle pets, a puffed-up beard.', 'Reggie\'s beard is puffed with pride.'],
      feed: ['Cricket o\'clock!', 'Reggie snapped up a crunchy little snack.'],
      play: ['A tiny dragon hop.', 'One little adventure, together.'],
      nap: ['Basking mode: on…', 'Reggie is napping on his warm rock.'],
      wake: ['Good morning, sunshine.', 'Reggie is back from his basking nap.'],
      talk: ['A little thought from Reggie.', 'A few warm words, just for you.'],
      dance: ['A tiny happy wiggle.', 'Even dragons dance sometimes.'],
      'catch-star': ['A worm caught! 🪱', 'Reggie snapped up another wiggly worm.'],
    }),
    bubbles: { pet: 'happy beard ♡', feed: 'crunch crunch… 🦗', play: 'wheee ✧', sleep: 'z z z', walk: '', idle: '' },
    toy: { icon: '🪱', word: 'worm', plural: 'worms', caught: 'got the worm! 🪱' },
    speech: { idle: 'hello again ☀', walk: 'a little stroll ✧', sleep: 'dreaming of warm rocks ☾', pet: 'beard puff of joy ♡', feed: 'crickets?? for me?? 🦗', play: 'worm hunt time 🪱' } },
  neo: { name: 'Neo', manifest: 'neo.json', kind: 'cat',
    sayings: Object.freeze(['headphones on, world off ♫', 'strawberry is the best flavor. fight me 🍓', 'Cy says hi ♡', 'have you met Byte? he’s my boyfriend ♡', 'Byte saved me a star ✧',
      'one more song, then a nap ☾', 'my heart charm says you’re cute ♡', 'neapolitan mood today ✧']),
    events: Object.freeze({
      hello: ['A new little chapter for Neo.', 'Neo turned her headphones up and settled in.'],
      pet: ['A few gentle pets, a happy purr.', 'Neo leaned right into those pets.'],
      feed: ['Strawberry scoop time!', 'Neo licked up a pink little treat.'],
      play: ['A tiny pounce.', 'One little adventure, together.'],
      nap: ['Lo-fi nap mode…', 'Neo is napping with her headphones on.'],
      wake: ['Good morning, sweet thing.', 'Neo is back from her nap.'],
      talk: ['A little thought from Neo.', 'A few soft words, just for you.'],
      dance: ['A tiny headphone bop.', 'Neo found the beat.'],
      'catch-star': ['A strawberry caught! 🍓', 'Neo batted down another strawberry.'],
    }),
    bubbles: { pet: 'purrr ♡', feed: 'strawberry scoop! 🍦', play: 'pounce ✧', sleep: 'z z z', walk: '', idle: '' },
    toy: { icon: '🍓', word: 'strawberry', plural: 'strawberries', caught: 'got a strawberry! 🍓' },
    speech: { idle: 'hiii ♫', walk: 'a little stroll ✧', sleep: 'dreaming in pink ☾', pet: 'purrr… more pls ♡', feed: 'ice cream?? for me?? 🍦', play: 'catch the strawberries 🍓' } },
});
const PET_IDS = Object.keys(PETS);
module.exports = { PETS, PET_IDS };
