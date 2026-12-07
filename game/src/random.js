// random.js — mulberry32, a tiny seeded RNG. Every AI tie-break, confetti
// burst and shot-scene wobble comes from it, so the same seed always gives
// the same match.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random number in [min, max). */
export function range(rng, min, max) {
  return min + rng() * (max - min);
}

/** Pick one item from an array, uniformly. */
export function pick(rng, items) {
  return items[Math.floor(rng() * items.length)];
}
