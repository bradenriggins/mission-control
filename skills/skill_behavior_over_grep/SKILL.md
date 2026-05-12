---
name: skill_behavior_over_grep
description: >
  Tests that assert on source content are second-class evidence. Real behavior probes are first-class.
---

# Behavior Over Source-Grep

**Hard rule:** A passing test that asserts on source content does NOT prove correct behavior. Only behavior probes do.

## Why
Round 1 of V2 reliability shipped a "make trust" suite of 12/12 PASS — but the suite was largely source-grep theater. Round 2 caught real failures the green suite missed. The user's lived experience overrides any test that says "all green" without actually running the system.

## How to apply
- Prefer probes that run actual chat sessions, real RPC traffic, real journal entries.
- Source-grep is acceptable ONLY as a quick canary, never as the sole evidence.
- Every reliability assertion needs an executable probe that exercises the real path end-to-end.
- "Eyeball the log" is also evidence — better than nothing — but probes that auto-fail are gold.

## Citing evidence
- BEHAVIOR PROBE: "Ran scripts/probes/chat-roundtrip.sh against braden sidecar, message round-tripped byte-exact, see state/probes/chat-roundtrip-2026-05-11.jsonl"
- SOURCE GREP: "grep'd for StringDecoder in chat-server.js, found at line 42 — but this does NOT prove the parser handles chunk boundaries; need a probe."

## Verdict ladder
1. Behavior probe (real input → real output) — first-class.
2. Unit test of the actual function — second-class but acceptable.
3. Source grep / file presence — canary only, never sufficient.