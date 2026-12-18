# Treadmill Player Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `run.html`, a player where the Run500 (FTMS over Web Bluetooth) drives the video speed and the player drives the incline.

**Architecture:** FTMS protocol code goes in `ftms.js` (plain script like `incline.js`, also loadable from Node for tests): pure parse/encode functions, plus a Web Bluetooth treadmill and a simulated one with the same interface. `run.html` is a copy of `play.html` with the manual speed controls replaced by the treadmill, a full-screen video with a translucent overlay, and a summary.

**Tech Stack:** plain HTML/JS, Web Bluetooth (Chrome), `node --test` for `ftms.js`.

**Spec:** `docs/superpowers/specs/2026-12-18-treadmill-player-design.md`; protocol facts in `docs/notes.md` ("Treadmill over Bluetooth").

## Global Constraints

- `play.html` is not changed.
- No build step; scripts loaded with `<script src>`.
- The page never sends a target speed. It sends: request control, set target incline, stop (and start only in `?sim`).
- Incline sent = plan segment grade clamped to 0–10 %, rounded to 0.5 %.
- Test names start with "should".

## Review Focus

- BLE drops mid-run: video pauses and a big "Treadmill disconnected – the belt may still be running" warning shows; reconnect resumes control.
- Treadmill already running when connected: video starts at the first fragment and plays at once.
- Speed changed with the remote: rate follows within one data notification (~0.2 s).
- Seeking past the end / last fragment ends: stop is sent once, the summary shows once.
- Incline command rejected (result code ≠ 1): shown in the nerd line, run continues.

---

### Task 1: `ftms.js` – protocol and treadmill objects

**Files:**
- Create: `ftms.js`
- Test: `test/ftms.test.js`

**Interfaces:**
- Produces:
  - `Ftms.parseTreadmillData(dataView) -> {speed: m/s, distance: m|null, incline: %|null, kcal: number|null, elapsed: s|null}` (all FTMS 2ACD flag fields skipped correctly; only these returned).
  - `Ftms.encodeIncline(pct) -> Uint8Array` (`03 <sint16 0.1 %>`), `Ftms.REQUEST_CONTROL`, `Ftms.START`, `Ftms.STOP` (`00`, `07`, `08 01`).
  - `Ftms.clampIncline(pct) -> number` (0–10, step 0.5).
  - `new Ftms.BleTreadmill()` and `new Ftms.SimTreadmill()`, both with: `async connect()`, `async setIncline(pct)`, `async start()`, `async stop()`, `onData(cb)` (cb gets the parsed object), `onDisconnect(cb)`, `connected: bool`, `lastError: string|null`. `BleTreadmill.connect()` asks for a device with service `fitness_machine`, subscribes to 2ACD and 2AD9 indications, sends request control; on `gattserverdisconnected` calls the disconnect callback; `reconnect()` re-uses the device. Control point writes are queued (one at a time, waiting for the indication). `SimTreadmill` emits data at 5 Hz; `speedUp()/speedDown()` ±0.5 km/h, `start()` → 1 km/h, `stop()` → 0; kcal ≈ 1 kcal per 10 s per 10 km/h.

- [ ] **Step 1: Write failing tests** with bytes captured from the Run500:
  - `should parse speed, distance, incline, energy and elapsed` — `8c 05 90 01 14 00 00 1e 00 11 00 03 00 b8 01 07 00 22 00` → speed 4.0 km/h (≈1.111 m/s), distance 20, incline 3.0, kcal 3, elapsed 34.
  - `should parse a stopped treadmill` — `8c 05 00 00 00 …` → speed 0.
  - `should skip fields when speed flag is "more data"` — flags bit 0 set → speed null not thrown.
  - `should encode incline in tenths of a percent` — `encodeIncline(2)` → `03 14 00`; `encodeIncline(0)` → `03 00 00`.
  - `should clamp incline to the Run500 range` — −3 → 0, 12 → 10, 2.3 → 2.5.
- [ ] **Step 2:** `node --test test/` → FAIL (module missing).
- [ ] **Step 3:** implement `ftms.js` (same module pattern as `incline.js`).
- [ ] **Step 4:** `node --test test/` → PASS.
- [ ] **Step 5:** commit `ftms.js`, `test/ftms.test.js`.

### Task 2: `run.html`

**Files:**
- Create: `run.html` (start from a copy of `play.html`)

**Interfaces:**
- Consumes: `Ftms.*` from Task 1, `Incline.*`.

Behaviour (manual check in Chrome with `run.html?sim`, data from `data/`):
- [ ] **Step 1:** copy `play.html`; remove target speed input/buttons/unit, interval/step inputs (keep defaults 60 s / 0.5 %). `target` = latest treadmill speed. Plan uses `max(target, 8 km/h)` for the minimal segment length so it is not rebuilt at 0 speed; rebuild only when the speed changes by ≥ 0.5 km/h.
- [ ] **Step 2:** start panel (centred, translucent): file input, "Connect treadmill" button (sim: "Start simulated treadmill"), status of what is missing. Hidden once files are loaded and the treadmill is connected; video stands at `fragments[0].start + 0.05`.
- [ ] **Step 3:** run loop: video plays iff `ready() && connected && speed > 0 && !finished`; same `step()` steering as `play.html`. Track `runDist` (Σ speed·dt while playing), `runTime`, `climb` (Σ sentIncline/100 · Δdist), `kcal` from the treadmill (minus the value at the run start). On entering a plan segment whose clamped grade ≠ sent incline → `setIncline`. Send the first segment's incline right after connecting.
- [ ] **Step 4:** overlay: big — pace (min/km) and km/h, distance done / total km and %, time, kcal, climb, incline now and "→ X % in N m"; small line — original pace, route grade, rate ×, treadmill speed, last command error; translucent profile strip at the bottom. Text with shadow, readable on bright video.
- [ ] **Step 5:** end: no next fragment → `stop()` once, incline 0, summary overlay (time, distance, average pace, kcal, climb). Disconnect → pause + big warning + "Reconnect" button. Small "Stop" button and F for fullscreen; in sim ↑/↓ speed, Space start/pause.
- [ ] **Step 6:** verify in Chrome with `?sim`: stands at start, plays at sim speed, pause on stop, overlay numbers update, incline changes at segment starts, summary at the end (seek near the end via the profile). Commit `run.html`.

### Task 3: real treadmill check and docs

- [ ] **Step 1:** with the user: connect the Run500, start from the remote, change speed with the remote, check incline commands and the end stop.
- [ ] **Step 2:** README (`run.html` entry) and `docs/notes.md` (findings from the test); commit.
