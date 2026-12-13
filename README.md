# Virtual treadmill runs from amateur videos

Home-made alternative to commercial "virtual run" apps: play a first-person
running video in sync with a treadmill. The video speeds up or slows down with
your pace and the treadmill incline follows the hills of the original route.

All that is needed is a video recorded in one take and the GPS track of the
same run (GPX/FIT with timestamps).

## Status

Early experiments. Currently there is one tool:

- **`sync.html`** – a single-page tool for aligning a video with its GPS track.
  Open it in a browser (no server needed; the map needs internet access), load
  the video and the GPX file, then pair moments in the video with points on the
  map. It also shows the runner's pace and can play the video at a fixed
  treadmill pace. Sync points can be exported to and loaded from JSON.

See [`docs/notes.md`](docs/notes.md) for findings and design notes.
