---
name: skill_utf8_invariant
description: >
  UTF-8 in, UTF-8 out. No mojibake, no double-encoded entities, no smart-quote drift unless explicit.
---

# UTF-8 Encoding Invariant

**Hard rule:** Every Meridian write path must preserve UTF-8 byte-exact unless an explicit transformation is documented and tested.

## Invariants
- UTF-8 in, UTF-8 out.
- No mojibake (`â€™` etc. — that's UTF-8 bytes interpreted as Latin-1).
- No double-encoded HTML entities (`&amp;amp;` is a bug).
- ASCII apostrophe (U+0027) and right single quote (U+2019) are NOT interchangeable — preserve whichever the source used.
- Chunk-boundary safety: byte-stream parsers MUST use `StringDecoder` from `node:string_decoder`, not `Buffer.toString('utf8')`.

## Known sites
- chat-server.js — Claude stream-json parser (Round 2 fix)
- canvas_send.sh — Canvas write path (Round 4 fix: was the unfixed twin of mindtap_send.sh)
- mindtap_send.sh — MindTap write path
- html_entities.js — entity decode helper (ported from iMac V1)
- canvas_link_validator.py — validator

## How to test
- Round-trip a string containing U+2019 + accented chars + em dash through every write path.
- Assert byte-exact equality at every link in the chain.
- If a transformation IS documented (e.g. HTML escape on display), prove the inverse is correct.

## When the user complains about apostrophes
This is the canonical encoding bug. Default suspicion: chunk-boundary failure or double-encode. Run the probe suite first; trust the user's report.