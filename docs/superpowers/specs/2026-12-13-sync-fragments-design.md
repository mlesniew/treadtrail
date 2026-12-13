# Sync by video fragments – design

## Why

With a single sync point the video stays in sync with the GPX track over long
stretches (camera and GPS clocks agree within ~1 s over 28 min). Jumps only
appear at video cuts. Interpolating between sync points also smears a cut over
the whole interval between the two points around it (Bali: a ~5.6 s jump spread
over 8 s), which gives a wrong pace there. Around the Bali cut the author also
talks to the camera, and that part should be skipped while running.

## Goals

- Sync is a list of **fragments**: continuous parts of the video without cuts,
  each with one constant offset (video time ↔ GPX moving time, slope 1).
- Video outside all fragments (intro, the author's talk, outro) is skipped in
  fixed-pace mode.

## Non-goals

- Conversion of the old `points` format (one dataset, rewritten by hand).
- Automatic cut detection.
- Drift correction inside a fragment.

## Approaches

1. Keep the sync points and add extra points around cuts (current approach):
   smears cuts and cannot skip footage. Rejected.
2. Fragments with start, end and one anchor (chosen): matches the data – one
   offset per uncut piece – and makes skipping a gap between fragments natural.
3. Fragments mapped to absolute GPX time, with every recording pause as a cut:
   needs a fragment per pause. Rejected; moving time already handles pauses.

## Design

- Fragment = `{ start_s, end_s, anchor: { video_s, gpx_index } }`; fragments do
  not overlap; offset = moving time of `gpx_index` − `video_s`.
- File `*.sync.json`: `{ "gpx": "...", "fragments": [ { "start_s", "end_s",
  "anchor": { "video_s", "gpx_index", "gpx_time", "gpx_moving_s" } } ] }`
  (`gpx_time`, `gpx_moving_s` informational).
- Editing in `sync.html`: `[` sets the start, `]` the end of a fragment at the
  current frame; clicking the map + `S` sets the anchor of the fragment the
  video is in. Table: start, end, length, offset, delete; clicking a row seeks
  to the fragment start.
- Normal playback skips nothing; outside fragments the map marker is hidden and
  the pace shows "skipped".
- Fixed-pace mode: before a fragment or at its `end_s` seek to the next
  fragment's `start_s`; stop at the end of the last fragment. The virtual
  runner restarts from the new position (as after any seek).
- Update `docs/notes.md` (sync format and cut handling).

## Left to the builder

- Exact UI for creating a fragment (e.g. `[` outside any fragment starts a new
  one, `]` closes the fragment being edited) and validation messages.
- Rewriting `data/bali-01/sync.json` by hand; the user fine-tunes boundaries.
