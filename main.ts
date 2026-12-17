// Bulk IBAN checksum validator (ISO 13616 mod-97), one byte pass.
//
// Reads the single /input/<id>.in file (MAKEFUN_INPUT_DIR overrides the
// directory for grade-local) and writes one "<CC> VALID|INVALID" line per
// input line to /output/<id>.out (MAKEFUN_OUTPUT_DIR likewise).
//
// Per line: spaces are skipped and a-z is upper-cased on the fly. The
// first two non-space characters must be ASCII letters, else the answer
// is "XX INVALID"; characters 3-4 must be digits and the rest ASCII
// alphanumeric, total length 15..34. Any conclusive failure answers at
// once and skips to the next newline with Buffer.indexOf (native memchr)
// instead of scanning the rest of the line in JS.
//
// Checksum without BigInt and with rare reductions: the body (from the
// 5th character) is accumulated as r = r*10 + d for a digit and
// r = r*3 + L for a letter of value L (10..35), because appending a
// letter's two decimal digits multiplies by 100, and 100 = 3 (mod 97).
// Four body characters at a time go through a pair table (below): two
// packed pair codes combine into one r update. r is reduced mod 97
// only once it passes 8e11, so every intermediate stays an exact
// integer below 2^53. Appending the first four characters at the end
// multiplies r by 3*3*10*10 = 900 = 27 (mod 97) and adds
// f0*300 + f1*100 + f2*10 + f3, so validity is that total being 1 mod 97.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

let file = '';
for (const name of readdirSync(inDir)) {
  if (name.endsWith('.in')) { file = name; break; }
}
if (!file) process.exit(0);

const buf = readFileSync(inDir + '/' + file);
const n = buf.length;

// V[byte]: -3 other, -2 newline, -1 space, 0..9 digit, 10..35 letter.
// M[byte]: checksum multiplier, 10 for digits, 3 for letters.
const V = new Int8Array(256).fill(-3);
const M = new Uint8Array(256);
V[10] = -2;
V[32] = -1;
const alnumBytes = new Uint8Array(62);
for (let i = 0; i < 10; i++) { V[48 + i] = i; M[48 + i] = 10; alnumBytes[i] = 48 + i; }
for (let i = 0; i < 26; i++) {
  V[65 + i] = V[97 + i] = 10 + i;
  M[65 + i] = M[97 + i] = 3;
  alnumBytes[10 + i] = 65 + i;
  alnumBytes[36 + i] = 97 + i;
}

// PC[b0 | b1<<8] packs a pair of alphanumeric bytes as
// (multiplier << 9) | addend, where applying the pair is
// r = r*multiplier + addend; 0 means the pair is not two alphanumerics.
// The addend is at most 35*10 + 9 = 359, so it fits in 9 bits.
const PC = new Int32Array(65536);
for (let x = 0; x < 62; x++) {
  const b0 = alnumBytes[x];
  for (let y = 0; y < 62; y++) {
    const b1 = alnumBytes[y];
    PC[b0 | (b1 << 8)] = ((M[b0] * M[b1]) << 9) | (V[b0] * M[b1] + V[b1]);
  }
}

let out = Buffer.allocUnsafe(n + 64);
let p = 0;
function emit(a, b, valid) {
  if (p + 11 > out.length) {
    const bigger = Buffer.allocUnsafe(out.length * 2 + 64);
    out.copy(bigger, 0, 0, p);
    out = bigger;
  }
  out[p++] = a;
  out[p++] = b;
  out[p++] = 32;
  if (valid) {
    out[p++] = 86; out[p++] = 65; out[p++] = 76; out[p++] = 73; out[p++] = 68;
  } else {
    out[p++] = 73; out[p++] = 78; out[p++] = 86; out[p++] = 65;
    out[p++] = 76; out[p++] = 73; out[p++] = 68;
  }
  out[p++] = 10;
}

let pos = 0;      // non-space characters seen on this line
let r = 0;        // body checksum accumulator (see header)
let c0 = 88, c1 = 88;          // country-code bytes ('X' until set)
let f0 = 0, f1 = 0, f2 = 0, f3 = 0;  // first four character values
let started = false;           // any byte seen since the last newline

function finishLine() {
  if (pos >= 15) {
    const total = r * 27 + f0 * 300 + f1 * 100 + f2 * 10 + f3;
    emit(c0, c1, total % 97 === 1);
  } else if (pos >= 2) {
    emit(c0, c1, false);
  } else {
    emit(88, 88, false);
  }
  pos = 0;
  r = 0;
  started = false;
}

for (let i = 0; i < n; i++) {
  if (pos > 3) {
    // Fast body path: four alphanumeric bytes in one update, falling
    // back to a pair, then to the single-byte handling below (spaces,
    // newlines, punctuation and non-ASCII bytes all miss the table).
    if (pos < 31 && i + 3 < n) {
      const code1 = PC[buf[i] | (buf[i + 1] << 8)];
      if (code1 !== 0) {
        const code2 = PC[buf[i + 2] | (buf[i + 3] << 8)];
        started = true;
        if (code2 !== 0) {
          const mul2 = code2 >> 9;
          r = r * ((code1 >> 9) * mul2) + (code1 & 511) * mul2 + (code2 & 511);
          pos += 4;
          i += 3;
        } else {
          r = r * (code1 >> 9) + (code1 & 511);
          pos += 2;
          i += 1;
        }
        if (r > 8e11) r %= 97;
        continue;
      }
    } else if (pos < 33 && i + 1 < n) {
      const code1 = PC[buf[i] | (buf[i + 1] << 8)];
      if (code1 !== 0) {
        started = true;
        r = r * (code1 >> 9) + (code1 & 511);
        if (r > 8e11) r %= 97;
        pos += 2;
        i += 1;
        continue;
      }
    }
  }
  const b = buf[i];
  const v = V[b];
  if (v >= 0) {
    started = true;
    if (pos > 3) {
      if (pos === 34) {
        // 35th character: too long whatever follows.
        emit(c0, c1, false);
        i = buf.indexOf(10, i);
        pos = 0; r = 0; started = false;
        if (i < 0) break;
      } else {
        r = r * M[b] + v;
        if (r > 8e11) r %= 97;
        pos++;
      }
    } else if (pos === 0) {
      if (v < 10) {
        emit(88, 88, false);
        i = buf.indexOf(10, i);
        pos = 0; r = 0; started = false;
        if (i < 0) break;
      } else { c0 = v + 55; f0 = v; pos = 1; }
    } else if (pos === 1) {
      if (v < 10) {
        emit(88, 88, false);
        i = buf.indexOf(10, i);
        pos = 0; r = 0; started = false;
        if (i < 0) break;
      } else { c1 = v + 55; f1 = v; pos = 2; }
    } else if (pos === 2) {
      if (v > 9) {
        emit(c0, c1, false);
        i = buf.indexOf(10, i);
        pos = 0; r = 0; started = false;
        if (i < 0) break;
      } else { f2 = v; pos = 3; }
    } else {
      if (v > 9) {
        emit(c0, c1, false);
        i = buf.indexOf(10, i);
        pos = 0; r = 0; started = false;
        if (i < 0) break;
      } else { f3 = v; pos = 4; }
    }
  } else if (v === -1) {
    started = true;
  } else if (v === -2) {
    finishLine();
  } else {
    // Punctuation or a non-ASCII byte: conclusively invalid.
    if (pos >= 2) emit(c0, c1, false);
    else emit(88, 88, false);
    i = buf.indexOf(10, i);
    pos = 0; r = 0; started = false;
    if (i < 0) break;
  }
}
if (started) finishLine();

const outPath = outDir + '/' + file.slice(0, -3) + '.out';
try {
  writeFileSync(outPath, out.subarray(0, p));
} catch {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(outPath, out.subarray(0, p));
}
