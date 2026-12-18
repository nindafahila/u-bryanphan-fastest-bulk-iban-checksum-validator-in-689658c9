// Bulk IBAN checksum validator (Node 22, standard library only).
//
// One pass over the input Buffer.  A 256-entry table classifies every
// byte: digits keep their value, letters (either case) map to 10..35,
// space and newline get sentinel codes, everything else is invalid.
// The non-space characters of a line are collected into a reused
// scratch array; the moment a line is conclusively bad (a character
// outside the pattern, a digit where a letter belongs, a 35th
// character) the rest of the line is skipped with Buffer.indexOf,
// which is a native memchr.  Answers are written as raw bytes into a
// preallocated output buffer, so a valid line costs no allocation.
//
// Checksum: ISO 13616 moves the first four characters to the end and
// expands each letter to two digits.  With the characters already in
// scratch, that is just iterating scratch[4..] then scratch[0..4],
// folding r = r*10 + d for a digit and r = r*100 + v for a letter,
// reducing mod 97 every few steps so r stays an exact integer.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SPACE = 36;
const NEWLINE = 37;
const BAD = -1;

const VALUE = new Int8Array(256).fill(BAD);
for (let d = 0; d <= 9; d++) VALUE[48 + d] = d;
for (let i = 0; i < 26; i++) {
  VALUE[65 + i] = 10 + i; // A-Z
  VALUE[97 + i] = 10 + i; // a-z
}
VALUE[32] = SPACE;
VALUE[10] = NEWLINE;

function solve(data) {
  const n = data.length;
  let out = Buffer.allocUnsafe(Math.max(1024, n + 64));
  let used = 0;
  const scratch = new Int8Array(40);
  let pos = 0;

  const emit = (cc0, cc1, valid) => {
    if (used + 11 > out.length) {
      const bigger = Buffer.allocUnsafe(out.length * 2);
      out.copy(bigger);
      out = bigger;
    }
    out[used++] = cc0;
    out[used++] = cc1;
    out[used++] = 32;
    if (valid) {
      out[used++] = 86; out[used++] = 65; out[used++] = 76;
      out[used++] = 73; out[used++] = 68; out[used++] = 10;
    } else {
      out[used++] = 73; out[used++] = 78; out[used++] = 86;
      out[used++] = 65; out[used++] = 76; out[used++] = 73;
      out[used++] = 68; out[used++] = 10;
    }
  };

  while (pos < n) {
    // Collect one line's non-space character values.
    let count = 0;
    let bad = false;
    while (pos < n) {
      const v = VALUE[data[pos++]];
      if (v === NEWLINE) break;
      if (v === SPACE) continue;
      if (v === BAD || count === 34) { bad = true; break; }
      // Positions 0-1 must be letters, 2-3 must be digits.
      if (count < 2 ? v < 10 : count < 4 && v > 9) { bad = true; break; }
      scratch[count++] = v;
    }
    if (bad) {
      // Skip whatever is left of this line natively.
      if (pos < n && data[pos - 1] !== 10) {
        const nl = data.indexOf(10, pos);
        pos = nl === -1 ? n : nl + 1;
      }
      if (count >= 2) {
        emit(55 + scratch[0], 55 + scratch[1], false);
      } else {
        emit(88, 88, false); // XX
      }
      continue;
    }
    if (count < 2) { emit(88, 88, false); continue; }
    const cc0 = 55 + scratch[0]; // value 10..35 -> 'A'..'Z'
    const cc1 = 55 + scratch[1];
    if (count < 15) { emit(cc0, cc1, false); continue; }
    let r = 0;
    let steps = 0;
    for (let i = 4; i < count; i++) {
      const v = scratch[i];
      r = v > 9 ? r * 100 + v : r * 10 + v;
      if (++steps === 4) { r %= 97; steps = 0; }
    }
    r %= 97; // the four head characters below must not overflow 2^53
    for (let i = 0; i < 4; i++) {
      const v = scratch[i];
      r = v > 9 ? r * 100 + v : r * 10 + v;
    }
    emit(cc0, cc1, r % 97 === 1);
  }
  return out.subarray(0, used);
}

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
mkdirSync(outDir, { recursive: true });
for (const name of readdirSync(inDir)) {
  if (!name.endsWith('.in')) continue;
  const answer = solve(readFileSync(join(inDir, name)));
  writeFileSync(join(outDir, name.slice(0, -3) + '.out'), answer);
}
