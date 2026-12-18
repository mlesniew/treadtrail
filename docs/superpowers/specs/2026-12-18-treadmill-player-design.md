# Treadmill-controlled player (`run.html`) – short design

**Intent.** First real run with a video and the Run500 over Bluetooth: the
treadmill drives the video, the player drives the incline. Keep it simple.

**Goals.**
- New page `run.html`, a copy of `play.html` (which stays as it is).
- Connect the treadmill (Web Bluetooth, FTMS, see `docs/notes.md`); after
  connecting the video stands at the start of the first fragment.
- The runner starts the belt with the remote; the video plays while the
  treadmill speed is above 0, at that speed (same rate steering as `play.html`).
- The player sets the target incline when a new plan segment starts, clamped to
  0–10 %; the incline change is assumed instant.
- The treadmill controls the speed; the page never sends a speed.
- Pause or stop on the treadmill pauses the video; moving again resumes it.
- At the end of the video the page sends stop and shows a summary: time,
  distance, average pace, kcal, climb.
- The video fills the screen; big translucent numbers over it (pace, speed,
  distance done / total and %, time, kcal, climb so far, incline now and the
  next change with its distance), small nerd details (original pace, route
  grade, rate multiplier, treadmill speed), a translucent profile strip.

**Non-goals.** Incline lead time, speed control from the page, remembering
runs, Android TV.

**Constraints.** Single file, no build step, Chrome with Web Bluetooth. The
remote keeps working while the page has control (known from Kinomap). The belt
keeps running when BLE drops: show a big warning and pause the video. Negative
route grades become 0 %.

**Approaches.** (a) Web Bluetooth straight from the page – chosen, Chrome on
this machine supports it, no extra process. (b) A Python bridge (bleak +
WebSocket) – an extra program to run, only needed without Web Bluetooth.
(c) Sharing code between `play.html` and `run.html` – rejected for now (YAGNI);
the copy is allowed.

**Calls left to the builder (mine).**
- Distance is integrated from the treadmill speed (the treadmill's own
  distance has 10 m steps); kcal come from the treadmill.
- Climb = Σ incline × distance run, from the incline actually sent.
- `run.html?sim`: a simulated treadmill (↑/↓ speed, Space start/pause) for
  testing without the device; only there does the page "start" the belt.
- Before the run: a small panel with file loading and "Connect treadmill"; it
  hides while running. F toggles fullscreen; a small "Stop" button sends stop.
