# CLAUDE.md

Project: play amateur first-person running videos in sync with a home treadmill
(pace → video playback rate, route elevation → treadmill incline). See
`README.md` and `docs/notes.md` (findings, data formats, sync and incline
design, next steps) before starting work.

The user writes in Polish; reply in Polish. Code, UI and repository docs are in
English (the repo may be public).

## Layout

- `sync.html` – standalone page (Leaflet + OSM from CDN, no build step) for
  aligning a video with its GPX track; also shows pace and has a fixed-pace
  playback mode.
- `docs/notes.md` – shared knowledge; keep it updated when we learn something.
- `data/` – local test material (videos, GPX, sync JSON), **git-ignored**,
  one subdirectory per dataset (e.g. `data/bali-01/`).
- `PRIVATE.md` – private notes (who provided which data, contact history),
  **git-ignored**. Never copy its content (names, channels, contacts) into
  tracked files, commits or GitHub.

## Rules

- Never commit videos, GPS tracks or anything from `data/`: the material
  belongs to the video authors and was shared for personal use only.
- Keep things simple (YAGNI); small single-file tools are fine for experiments.
- Data files from the web are untrusted: analyse them with scripts kept outside
  `data/`, run Python with `-I`.
