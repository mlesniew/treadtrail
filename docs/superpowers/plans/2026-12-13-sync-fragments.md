# Sync by Video Fragments Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace interpolated sync points in `sync.html` with fragments (start, end, one anchor) and skip footage outside fragments in fixed-pace mode.

**Architecture:** Single-file page, no build step. A `fragments` array replaces `syncPoints`; video↔moving-time mapping becomes a per-fragment constant offset. Fixed-pace mode seeks over gaps.

**Tech Stack:** Plain JS + Leaflet (CDN), opened directly in a browser.

**Spec:** `docs/superpowers/specs/2026-12-13-sync-fragments-design.md`

## Global Constraints

- No build step, no new dependencies; UI and code in English.
- Never commit anything from `data/`.
- The project has no test infrastructure; verification is manual in the browser with `data/bali-01/` (YAGNI – no test harness for a single-file experiment).

## Review Focus

- Video exactly at `end_s` of fragment A and `start_s` of B (touching fragments): mapping uses B, no seek loop.
- Fragment without an anchor (only `[`/`]` set): treated as not synced – marker hidden, fixed-pace mode skips it rather than crashing.
- `]` before `start_s` or overlapping a neighbour: rejected with an alert, data unchanged.
- Fixed-pace mode enabled while the video is before the first fragment: seeks to its start immediately.
- Seeking by hand into a gap during fixed-pace playback: jumps to the next fragment, at the end of the last one pauses.

---

### Task 1: Fragment model, mapping, file format

**Files:**
- Modify: `sync.html` (state, loading, mapping, render, export, keyboard)

**Interfaces:**
- Produces:
  - `let fragments = []` – `{ start: s, end: s, anchor: { video: s, idx } | null }`, kept sorted by `start`, persisted in `localStorage['sync:' + gpxName]`.
  - `fragmentAt(tv) -> fragment | null` – fragment with `start <= tv < end` (the last one also matches `tv == end`); returns fragments without an anchor too, callers check `anchor`.
  - `videoToMoving(tv) -> number | null` – `track[anchor.idx].moving - anchor.video + tv` for an anchored fragment, else `null`.
  - `movingToVideo(m, frag) -> number` – inverse within the given fragment.
  - `nextFragment(tv) -> fragment | null` – first anchored fragment with `start > tv`.

- [ ] **Step 1:** Replace `syncPoints`/`syncArrays` with the above. Remove the old `interp`-over-sync-points mapping (keep `interp` for track arrays).
- [ ] **Step 2:** Keys: `[` – if the video is inside a fragment set its `start`, else create `{start: t, end: next fragment's start or video.duration, anchor: null}`; `]` – set `end` of the fragment the video is in (or the last fragment starting before `t`). Reject `end <= start` and overlaps with `alert`. `S` – set the anchor of `fragmentAt(t)` from `selectedIdx` (alert if outside a fragment). Update the header help text and the "Add sync point" button to "Set anchor (S)".
- [ ] **Step 3:** Table columns: `#`, start, end, length, offset (`moving − video` of the anchor, `–` if none), delete. Row click seeks to `start`. Map markers on anchors as today.
- [ ] **Step 4:** Outside an anchored fragment: hide `posMarker` (`remove()`), show `skipped` in place of the pace.
- [ ] **Step 5:** Load/export `{ gpx, fragments: [{ start_s, end_s, anchor: { video_s, gpx_index, gpx_time, gpx_moving_s } | null }] }`. A file without `fragments` → alert "Old sync format is not supported." Keep the existing gpx-name mismatch confirm and index validation.
- [ ] **Step 6: Verify in browser** – open `sync.html`, load Bali video + `track.gpx`; create fragment 1 (0 → before the author's talk) anchored at the old point 1 (video 161.208 ↔ index 197) and fragment 2 (after the talk → end) anchored at the old point 3 (1843.764 ↔ 1884). Check: marker follows the runner in both, disappears in the gap; offsets ≈ 35.8 s and 40.2 s; export → reload file restores the same table. Exercise the Review Focus rejection cases.
- [ ] **Step 7: Commit** `git add sync.html && git commit -m "Sync by video fragments instead of interpolated points"`

### Task 2: Skipping in fixed-pace mode

**Files:**
- Modify: `sync.html` (`fixedPaceStep`, `resetVirtual`)

**Interfaces:**
- Consumes: `fragmentAt`, `nextFragment`, `videoToMoving`, `movingToVideo(m, frag)` from Task 1.

- [ ] **Step 1:** At the start of `fixedPaceStep` (when the mode is on and playing): if `fragmentAt(t)` is not anchored or `t >= frag.end`, seek to `nextFragment(t).start`, or `video.pause()` if there is none; return. The existing `seeked` → `resetVirtual` restarts the virtual runner.
- [ ] **Step 2:** `desiredVideo` uses `movingToVideo(movingAtDist(virtualDist), frag)` of the current fragment; if it goes beyond `frag.end` the clamp on rate is enough (the end check seeks on).
- [ ] **Step 3: Verify in browser** – fixed pace 10 km/h, start a few seconds before the end of fragment 1: the video jumps over the talk to fragment 2 without a rate spike; start in the intro gap: jumps to fragment 1; near the end of the last fragment: pauses. Normal playback (mode off) plays the gap.
- [ ] **Step 4:** Update `docs/notes.md`: "Sync file format" section to the fragments format; replace the "extra sync points on both sides of the cut" and "linear interpolation between sync points" bullets with the fragment model (one offset per uncut fragment, gaps skipped); update "Pace sync" to mention skipping.
- [ ] **Step 5: Commit** `git add sync.html docs/notes.md && git commit -m "Skip footage between fragments in fixed-pace mode"`
