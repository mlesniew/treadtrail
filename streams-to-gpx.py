#!/usr/bin/env python3
"""Build a timed GPX track from the stream data of a Strava activity.

Usage: python3 -I streams-to-gpx.py streams.json START_UTC out.gpx
streams.json needs the "time", "latlng" and "altitude" streams; START_UTC is
the activity start, e.g. 2023-06-10T03:53:00Z.
"""
import json
import sys
from datetime import datetime, timedelta, timezone

streams_path, start, out_path = sys.argv[1:]
with open(streams_path, encoding="utf-8") as f:
    streams = json.load(f)
begin = datetime.fromisoformat(start.replace("Z", "+00:00")).astimezone(timezone.utc)

lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx creator="streams-to-gpx" version="1.1" xmlns="http://www.topografix.com/GPX/1/1">',
    " <trk>",
    "  <trkseg>",
]
for t, (lat, lon), ele in zip(streams["time"], streams["latlng"], streams["altitude"], strict=True):
    when = begin + timedelta(seconds=t)
    lines.append(
        f'   <trkpt lat="{float(lat):.7f}" lon="{float(lon):.7f}">'
        f"<ele>{float(ele):.1f}</ele><time>{when:%Y-%m-%dT%H:%M:%SZ}</time></trkpt>"
    )
lines += ["  </trkseg>", " </trk>", "</gpx>"]
with open(out_path, "w", encoding="utf-8") as f:
    f.write("\n".join(lines) + "\n")
