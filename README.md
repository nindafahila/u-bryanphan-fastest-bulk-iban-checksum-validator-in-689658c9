# Fastest Bulk IBAN Checksum Validator in Node

Entry for the make.fun bounty
`u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9`.

`main.ts` (Node 22, standard library only) reads the single `.in`
file in `/input` (or `$MAKEFUN_INPUT_DIR`) and writes one
`<CC> VALID|INVALID` line per input line to the matching `.out` file
in `/output` (or `$MAKEFUN_OUTPUT_DIR`). Spaces are stripped and
letters upper-cased; a line whose first two characters are not ASCII
letters answers `XX INVALID`. Otherwise it is valid exactly when it
is 15–34 characters, matches `^[A-Z]{2}\d{2}[A-Z0-9]+$`, and the
ISO 13616 mod-97 checksum (first four characters moved to the end,
letters expanded to 10–35) equals 1. No country list is consulted.

How it stays fast on ~100k lines per test:

- One pass over the input `Buffer` with a 256-entry byte table
  (digit/letter values, space and newline sentinels, invalid = -1).
  No per-line strings, no regex, no `BigInt`.
- A line's character values collect into one reused scratch array.
  The moment a line is conclusively bad — a character outside the
  pattern, a letter in the check digits, a 35th character — the rest
  of the line is skipped with `Buffer.indexOf`, a native memchr.
- The checksum folds the scratch array in rearranged order
  (`scratch[4..]` then `scratch[0..4]`), multiplying by 10 for a
  digit and 100 for a letter, reducing mod 97 every four steps so
  every intermediate stays an exact integer.
- Answers are written as raw bytes into a preallocated buffer; the
  only allocation per test is the input, the output, and the table.

[![make.fun · u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![rank](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/nindafahila/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![reward](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/nindafahila/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)

Bounty page: https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9
