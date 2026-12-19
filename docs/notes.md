# Findings and design notes

## Goal

Run on a home treadmill (Domyos Run500) in front of an Android TV while a
first-person running video plays in sync:

- video playback rate follows the treadmill speed,
- treadmill incline follows the elevation profile of the route.

Commercial apps (e.g. Kinomap) do this, but their sync is jumpy and the
subscription is expensive. Open-source alternative worth knowing: QZ
(qdomyos-zwift) supports Domyos treadmills and has "Kinomap-like" video + GPX
following, with mixed reports on sync quality.

## Source data

Amateur "virtual run" videos on YouTube, plus the GPS track of the same run
obtained from the video's author.

What we learned from the first dataset (iPhone / Apple Health export + Strava):

- **Original GPX from the watch/phone** (Apple Health): 1 point per second,
  **timestamps, no elevation**.
- **GPX exported from Strava**: the same points (rounded to 7 decimals), but
  **no timestamps, elevation added** (most likely from a terrain model), start
  and end trimmed (privacy zone), some stationary points removed.
- → timestamps come from the original file, elevation from Strava (match the
  points by position) or from a DEM.
- **Recording pauses**: the track has gaps (time jumps, sometimes with a
  position jump of hundreds of metres). In that dataset the camera was paused
  together with the watch, so using **moving time** (each gap counted as 1 s)
  makes video time ≈ moving time + constant offset.
- Video cuts that don't match a GPS pause also happen (author had technical
  problems and then talked to the camera for a few seconds).
- The camera clock and the GPS clock agreed within ~1 s over 28 minutes: one
  sync point keeps a whole uncut part of the video in sync, jumps only appear
  at cuts. Interpolating between sync points on both sides of a cut smears the
  jump over the whole interval and gives a wrong pace there.
- YouTube downloads: 720p H.264 mp4 (no audio) and 2160p VP9 webm. 720p is
  fine for desktop tests; 4K stutters when played faster than 1×.

### Strava activities of other athletes

- The GPX button on the activity page gives positions and elevation, **no
  timestamps**.
- The page's charts are fed by
  `/activities/<id>/streams?stream_types[]=time&stream_types[]=latlng&...`
  (needs a logged-in browser session). It returns one sample per GPX point, with
  time in seconds from the start (pauses show as jumps), so `streams-to-gpx.py`
  builds a complete timed track from it (the GPX button is not needed). Strava's terms forbid automated collection: fetch only
  single activities, with the author's consent.
- First case (Melasti Beach, Bali): 2526 points, 7 km, one pause of 133 s.
  The video (https://youtu.be/MMVvpe4Z0wk) has no cuts: one fragment with one
  sync point is enough (checked in `sync.html`), offset video − moving time
  ≈ 92 s. Its run timer and distance overlay shows video − 95 s, so treat such
  an overlay as good for checking a match, not for exact sync (about 3 s off).
  Video-to-track mapping for this author: see `virtualrunningtv-matches.md`.

## Sync file format (`*.sync.json`)

Sync is a list of **fragments**: parts of the video without cuts. Each has one
anchor pairing a video moment with a track point, which gives a constant offset
(moving time − video time, slope 1) for the whole fragment. Fragments don't
overlap; video outside them (intro, the author talking to the camera, outro) is
not mapped to the track and is skipped in fixed-pace mode.

```json
{
  "gpx": "track.gpx",
  "fragments": [
    { "start_s": 0, "end_s": 1833.5,
      "anchor": { "video_s": 161.208, "gpx_index": 197, "gpx_time": "...", "gpx_moving_s": 197 } }
  ]
}
```

`anchor.video_s` ↔ `anchor.gpx_index` is the actual pairing (`anchor` may be
`null` while editing); `gpx_time` and `gpx_moving_s` are informational. The
older `points` format (piecewise-linear interpolation) is not supported.

## Pace sync (design)

- Treadmill speed is stable and changes rarely; the runner's speed comes from
  GPS and is noisy → smooth it (window of ~±10 s over moving time; distance
  covered during recording pauses is ignored).
- Playback rate = treadmill speed / runner speed, plus a gentle
  position-based correction: integrate a "virtual distance" at the treadmill
  speed, map it to the desired video time and nudge the rate by the error.
  This prevents drift without visible jumps. Clamp the rate (0.25–4×); the
  upper clamp also fast-forwards through the author's stops.
- Video outside fragments is skipped (seek to the next fragment's start, pause
  after the last one); the virtual distance restarts at the new position, so
  the skipped part costs no extra running.
- Implemented in `sync.html` ("Run at a fixed pace") and in the player
  (`play.html`), which shows the treadmill speed, the original pace and the
  current playback rate in a thin bar under the video.

## Incline

Implemented in `incline.js` and shown in the player (route grade, treadmill
incline, the next change, and an elevation profile with the treadmill's plan).
For now the treadmill is assumed to change incline instantly and to have any
range.

- **Elevation source**: the timed GPX if it has `<ele>`, otherwise a second
  GPX without timestamps (Strava export) loaded alongside; its points are
  matched to the track by position (forward-only nearest search, so loops
  work; trimmed privacy zones get the nearest known elevation).
- **Profile**: elevation over route distance, every 10 m, moving average
  ±30 m. The shown grade is over ±25 m.
- **Segments**: dynamic programming over the profile points picks breakpoints;
  each segment is the chord between two profile points, scored by the squared
  deviation of the profile from it plus a fixed cost per segment (≈ 1 m RMS
  over a minimal segment). Minimal segment length = minimal time between
  changes (default 60 s) × treadmill speed, so the plan is rebuilt when the
  speed changes. Missing a summit or the start of a descent costs a lot, so
  breakpoints land there.
- **Total climb**: bumps shorter than a segment are averaged out by the chords
  (Bali, 60 s at 10 km/h: 147 m of 160 m). Climbs and descents are stretched
  separately to match the profile's totals (net change unchanged), then
  rounded to the step (default 0.5 %) carrying the rounding error to the next
  segment, without flipping a segment's direction. Equal neighbours merge.
  Bali: 160 m route vs 160 m treadmill, 30 changes.
- Skipped video between fragments is ignored (still counted as route
  distance).
- Later, for the real treadmill: clamp to its range (Run500: 0–10 %) and send
  the command ahead of time: change duration = |Δincline| / motor rate
  (Run500: about 5 s per 1 %); start when the remaining distance to the
  segment equals half of that duration at the current speed, so the middle of
  the change lands at the segment start.

## Treadmill over Bluetooth (Domyos Run500)

Tested on 2026-12-18 from Linux (BlueZ + Python `bleak`). The treadmill
advertises as `Domyos-TC-xxxx` and speaks the standard **FTMS** (Fitness
Machine Service, `0x1826`); no proprietary Domyos protocol is needed. It also
has Device Information (DECATHLON, model 8542707, firmware 0.14.1, software
1.1.18), Battery, User Data (height, age, weight, gender) and three unknown
vendor services we did not need.

- If the OS keeps the treadmill connected (paired), it stops advertising and
  another client cannot find it: disconnect it first.
- **Ranges** (read from FTMS): speed 1.0–16.0 km/h, step 0.1; incline
  0–10 %, step 0.5. Target setting features: speed and incline only.
- **Treadmill Data** (`0x2ACD`, notify, about 5 Hz; flags `0x058C`): speed
  (0.01 km/h), total distance (m, but changes in 10 m steps), incline (0.1 %)
  and ramp angle (0.1°), energy (total, per hour, per minute), heart rate
  (0 without a sensor), elapsed time (s).
- **Speed and incline in Treadmill Data are targets, not measurements**: they
  jump to the new value immediately, while the incline motor needs about 15 s
  for 3 % (up and down alike, so about 5 s per 1 %). Track the real incline
  ourselves from that rate if needed.
- **Control Point** (`0x2AD9`, write + indicate), all confirmed with
  `80 <op> 01` (success): request control `00`, start `07` (belt starts at
  1.0 km/h), set target speed `02 <uint16 0.01 km/h>`, set target incline
  `03 <sint16 0.1 %>`, stop `08 01`. Over BLE a target can be set directly
  (0 → 2 %, 1 → 3 km/h), unlike the console, which steps 0.5 km/h / 1 %.
- **Fitness Machine Status** (`0x2ADA`) reports changes from the console too:
  `04` started, `05 <speed>` target speed changed, `06 <incline>` target
  incline changed, `02 02` paused, `02 01` stopped. So the app can follow
  manual adjustments made by the runner.
- **Training Status** (`0x2AD3`): `0D` manual mode while running, `0B` cool
  down and `01` idle right after stop, then `0F` post-workout.
- **Safety**: when the BLE connection drops, the belt keeps running at the
  last speed. A client must send stop on exit and on errors; the safety key
  stays the last resort.
- **The remote keeps working** while the treadmill is controlled over BLE, and
  its changes are reported; `run.html` relies on it (the treadmill owns the
  speed, the page only sets the incline).
- **Web Bluetooth** (`run.html`, tested end to end with the Run500): Chrome on
  Linux exposes `navigator.bluetooth` only with
  `chrome://flags/#enable-experimental-web-platform-features`, and only on a
  secure context (`http://localhost` / `127.0.0.1` is fine). The OS may keep
  the treadmill connected; Chrome still lists it in the device picker.

## Next steps

- `run.html`: model the incline motor delay (about 5 s per 1 %), e.g. send
  the next incline ahead of the segment start.
- Pace sync where the runner slowed down or stopped (to show something,
  at traffic lights, talking to the camera; e.g. in the Bali video): the
  track's speed drops close to zero there, so at treadmill pace the video
  either speeds up absurdly or jumps. Needs its own design (e.g. cap the
  rate and let the runner fall behind, or skip such moments).
- Eventually: Android TV player app (video + BLE treadmill control).
