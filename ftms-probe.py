"""Probe a Bluetooth FTMS treadmill: print its notifications and send commands.

Usage: ftms-probe.py ADDRESS STEP...
STEP: listen:SECONDS | control | start | stop | pause | speed:KMH | incline:PCT | reset
Example: ftms-probe.py AA:BB:CC:DD:EE:FF control start listen:5 speed:3 listen:10 stop
Needs `bleak`. If the OS keeps the treadmill connected, disconnect it first.
"""
import asyncio
import struct
import sys
import time

from bleak import BleakClient, BleakScanner

U = "0000{}-0000-1000-8000-00805f9b34fb".format
DATA, STATUS, TRAINING, CP = U("2acd"), U("2ada"), U("2ad3"), U("2ad9")
T0 = time.monotonic()


def ts():
    return f"{time.monotonic() - T0:7.2f}"


def parse_treadmill(b):
    flags = struct.unpack_from("<H", b, 0)[0]
    i = 2
    out = {}

    def take(fmt, name, scale=1):
        nonlocal i
        v = struct.unpack_from(fmt, b, i)[0]
        i += struct.calcsize(fmt)
        out[name] = v * scale

    if not flags & 1:
        take("<H", "speed", 0.01)
    if flags & (1 << 1):
        take("<H", "avg_speed", 0.01)
    if flags & (1 << 2):
        out["distance"] = int.from_bytes(b[i:i + 3], "little")
        i += 3
    if flags & (1 << 3):
        take("<h", "incline", 0.1)
        take("<h", "ramp", 0.1)
    if flags & (1 << 4):
        take("<H", "elev_gain_pos", 0.1)
        take("<H", "elev_gain_neg", 0.1)
    if flags & (1 << 5):
        take("<B", "inst_pace", 0.1)
    if flags & (1 << 6):
        take("<B", "avg_pace", 0.1)
    if flags & (1 << 7):
        take("<H", "energy_total")
        take("<H", "energy_h")
        take("<B", "energy_min")
    if flags & (1 << 8):
        take("<B", "hr")
    if flags & (1 << 9):
        take("<B", "met", 0.1)
    if flags & (1 << 10):
        take("<H", "elapsed")
    if flags & (1 << 11):
        take("<H", "remaining")
    if flags & (1 << 12):
        take("<h", "force")
        take("<h", "power")
    out["flags"] = hex(flags)
    return out


def show(name):
    last = [None]

    def cb(_, b):
        if name in ("DATA", "TRAIN"):
            # elapsed and distance change every second; compare the rest
            key = bytes(b[:2] + b[5:15]) if name == "DATA" else bytes(b)
            if key == last[0]:
                return
            last[0] = key
        extra = ""
        if name == "DATA":
            try:
                extra = parse_treadmill(b)
            except Exception as e:
                extra = f"parse error {e}"
        print(ts(), name, b.hex(" "), extra, flush=True)
    return cb


async def main(addr, steps):
    dev = await BleakScanner.find_device_by_address(addr, timeout=20)
    async with BleakClient(dev or addr, timeout=20) as c:
        for uuid, name in [(DATA, "DATA"), (STATUS, "STATUS"), (TRAINING, "TRAIN"), (CP, "CP<-")]:
            await c.start_notify(uuid, show(name))

        async def cp(payload):
            print(ts(), "CP->", payload.hex(" "), flush=True)
            await c.write_gatt_char(CP, payload, response=True)
            await asyncio.sleep(0.5)

        for step in steps:
            cmd, _, arg = step.partition(":")
            if cmd == "listen":
                await asyncio.sleep(float(arg))
            elif cmd == "control":
                await cp(b"\x00")
            elif cmd == "reset":
                await cp(b"\x01")
            elif cmd == "speed":
                await cp(b"\x02" + struct.pack("<H", round(float(arg) * 100)))
            elif cmd == "incline":
                await cp(b"\x03" + struct.pack("<h", round(float(arg) * 10)))
            elif cmd == "start":
                await cp(b"\x07")
            elif cmd == "stop":
                await cp(b"\x08\x01")
            elif cmd == "pause":
                await cp(b"\x08\x02")
            else:
                raise SystemExit(f"bad step {step}")


if len(sys.argv) < 3:
    raise SystemExit(__doc__)
asyncio.run(main(sys.argv[1], sys.argv[2:]))
