# Virtual treadmill runs from amateur videos

Home-made alternative to commercial "virtual run" apps: play a first-person
running video in sync with a treadmill. The video speeds up or slows down with
your pace and the treadmill incline follows the hills of the original route.

All that is needed is a video recorded in one take and the GPS track of the
same run (GPX/FIT with timestamps).

## Status

Early experiments. Currently there are two main tools:

- **`sync.html`** – a single-page tool for aligning a video with its GPS track.
  Open it in a browser (no server needed; the map needs internet access), load
  the video and the GPX file, then pair moments in the video with points on the
  map. It also shows the runner's pace and can play the video at a fixed
  treadmill pace. Sync points can be exported to and loaded from JSON.
- **`play.html`** – the player: load the video, the GPX file and the sync JSON
  (they can be picked together) and run. Only the synced fragments are played;
  the video speeds up and slows down to match the treadmill speed, which can be
  changed at any time (buttons, ↑/↓, or typed in km/h or min/km). With
  elevation (in the GPX, or a second GPX such as a Strava export) it also
  shows the route grade and the planned treadmill incline, which changes at
  most once per a set time (default 60 s) in set steps (default 0.5 %). No
  treadmill connection.
- **`run.html`** – the same player driven by a Bluetooth FTMS treadmill
  (tested with a Domyos Run500) through Web Bluetooth in Chrome. The treadmill
  sets the speed (console or remote), the page sets the incline from the
  route, pauses with the belt, and stops the treadmill with a run summary at
  the end. Serve the repository over `http://localhost` (Web Bluetooth needs a
  secure context); on Linux enable
  `chrome://flags/#enable-experimental-web-platform-features`. `?sim` replaces
  the treadmill with a simulated one (↑/↓ speed, Space start/stop,
  D disconnect).

There is also **`streams-to-gpx.py`**, which builds a timed GPX track from the
stream data of a Strava activity (see [`docs/notes.md`](docs/notes.md)), and
**`ftms-probe.py`**, which reads and controls a Bluetooth FTMS treadmill from
the command line (used to explore the Domyos Run500).

See [`docs/notes.md`](docs/notes.md) for findings and design notes.
