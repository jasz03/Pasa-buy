# Rider Navigation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Turn-by-turn directions with voice for riders inside the PASA-BUY web app.

**Architecture:** The server asks Geoapify for instructions with the route it already requests. Pure functions in `shared/route.js` decide the next turn and what to say. `src/Tracking.jsx` shows and speaks them, and `MapView` can follow the rider.

**Tech Stack:** Existing Fastify, React and Leaflet; the browser's Web Speech API. No new package.

**Spec:** [2026-12-23-rider-navigation-design.md](../specs/2026-12-23-rider-navigation-design.md)

**Method:** Native, in one session. The owner approved building after the design.

## Global Constraints

- No extra Geoapify request, new key, cost, package or migration.
- Speech says only "the store" or "the customer". Voice is English.
- Speak at 200 m and 40 m, once each. Silent when accuracy is worse than 100 m.
- Reroute after two positions off the route and at least 30 seconds apart.
- Missing directions never remove the route line or the Google Maps link.

## Review Focus

- A route without instructions, or with broken ones: route and distance still work (Task 1).
- Two turns a few metres apart: the second is not announced early or twice (Task 1).
- The page is reloaded during a trip: the button asks for a tap (Task 3).
- The rider drags the map, then moves: the map stays where the rider put it (Task 3).
- The rider leaves the road: no old turn is shown or spoken (Task 3).

### Task 1: Turns from the route

**Files:** `server/geoapify.js`, `shared/route.js`, `test/locations.test.js`

**Produces:**
- `readRoute(data)` adds `steps: { at, text, type }[]`, where `at` is an index in `line`
- `progress(line, p)` adds `passed` and `along` (metres from the start to each point)
- `nextTurn(steps, now)` returns `{ step, distance, then }` or `null`
- `cue(turn, said, place)` returns the text to speak or `''`, and records it in the set `said`
- `turnText(step, place)` replaces Geoapify's arrival text with "Arrive at <place>."

- [x] Write tests: steps are read, broken steps dropped, instructions requested, turn order, 200 m and 40 m once each, close turns, arrival. Run `node --test test/locations.test.js`: fails.
- [x] Implement. Run again: passes.

### Task 2: Map that follows

**Files:** `src/Map.jsx`, `src/style.css`

**Produces:** `MapView` props `follow` (boolean) and `banner` (node shown above the map, also when expanded)

- [x] Centre on each `live` position at zoom 17 at first. Dragging stops it and shows **Follow me**. Without `follow` nothing changes.

### Task 3: Banner and voice

**Files:** `src/Tracking.jsx`, `src/style.css`, `qa/navigation.mjs`

- [x] Extend `qa/navigation.mjs` with a stand-in voice: first instruction, 200 m and 40 m cues once, weak GPS silent, off route, mute remembered, reload asks for a tap, arrival, no customer name spoken, drag and Follow me.
- [x] Implement. Run `npm.cmd run build` and `node qa/navigation.mjs`: passes.

### Task 4: Finish

- [x] Run all tests and browser checks, update `CLAUDE.md`, `DESIGN.md`, the roadmap, the ride test in `docs/GO-LIVE.md` and the handoff, then commit.
