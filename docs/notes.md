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

## Incline (design, not implemented yet)

- The treadmill changes incline slowly, so:
  1. build the elevation profile as a function of distance and smooth it,
  2. split it into segments of roughly constant grade (e.g. Douglas–Peucker
     with ~1–2 m tolerance, then merge segments shorter than ~150–200 m),
  3. round to the treadmill's incline step, clamp to its range (Run500 has, as
     far as we know, no negative incline → downhill = 0 %), skip changes < ~1 %.
- Send the command ahead of time: change duration = |Δincline| / motor rate
  (measure it once with a stopwatch); start when the remaining distance to
  the segment equals half of that duration at the current speed, so the middle
  of the change lands at the segment start.

## Next steps

- Measure the Run500 incline change rate.
- Check what the Run500 exposes over BLE (standard FTMS or the proprietary
  Domyos protocol), e.g. with nRF Connect.
- Script that merges the original track with Strava elevation and produces the
  incline segments.
- Eventually: Android TV player app (video + BLE treadmill control).
