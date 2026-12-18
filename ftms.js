// Bluetooth FTMS treadmill (tested with a Domyos Run500, see docs/notes.md), and a simulated one with the same
// interface. Plain script (no build step); the pure functions are also loadable from Node for tests.
const Ftms = (() => {
  const SERVICE = 0x1826, TREADMILL_DATA = 0x2acd, CONTROL_POINT = 0x2ad9;
  const REQUEST_CONTROL = new Uint8Array([0x00]), START = new Uint8Array([0x07]), STOP = new Uint8Array([0x08, 0x01]);
  const MAX_INCLINE = 10, INCLINE_STEP = 0.5;  // Run500
  const RESPONSE_TIMEOUT_MS = 3000;

  // Treadmill Data (0x2ACD). Speed in m/s; fields the treadmill does not send are null.
  function parseTreadmillData(dv) {
    const flags = dv.getUint16(0, true);
    let i = 2;
    const out = { speed: null, distance: null, incline: null, kcal: null, elapsed: null };
    const has = bit => flags & (1 << bit);
    if (!has(0)) { out.speed = dv.getUint16(i, true) / 360; i += 2; }  // 0.01 km/h
    if (has(1)) i += 2;  // average speed
    if (has(2)) { out.distance = dv.getUint16(i, true) + (dv.getUint8(i + 2) << 16); i += 3; }
    if (has(3)) { out.incline = dv.getInt16(i, true) / 10; i += 4; }  // incline, then ramp angle
    if (has(4)) i += 4;  // elevation gain
    if (has(5)) i += 1;  // instantaneous pace
    if (has(6)) i += 1;  // average pace
    if (has(7)) { out.kcal = dv.getUint16(i, true); i += 5; }  // total, per hour, per minute
    if (has(8)) i += 1;  // heart rate
    if (has(9)) i += 1;  // MET
    if (has(10)) { out.elapsed = dv.getUint16(i, true); i += 2; }
    return out;
  }

  function encodeIncline(pct) {
    const b = new Uint8Array(3);
    b[0] = 0x03;
    new DataView(b.buffer).setInt16(1, Math.round(pct * 10), true);
    return b;
  }

  const clampIncline = pct => Math.min(Math.max(Math.round(pct / INCLINE_STEP) * INCLINE_STEP, 0), MAX_INCLINE);

  class BleTreadmill {
    constructor() {
      this.connected = false;
      this.lastError = null;
      this._data = () => {};
      this._disconnect = () => {};
      this._queue = Promise.resolve();
      this._pending = null;  // resolves with the control point response
    }
    onData(cb) { this._data = cb; }
    onDisconnect(cb) { this._disconnect = cb; }

    async connect() {
      if (!navigator.bluetooth) throw new Error('Web Bluetooth is not available in this browser (on Linux enable chrome://flags/#enable-experimental-web-platform-features)');
      this.device = await navigator.bluetooth.requestDevice({ filters: [{ services: [SERVICE] }] });
      this.device.addEventListener('gattserverdisconnected', () => {
        this.connected = false;
        this._disconnect();
      });
      await this.reconnect();
    }

    async reconnect() {
      const server = await this.device.gatt.connect();
      const service = await server.getPrimaryService(SERVICE);
      const data = await service.getCharacteristic(TREADMILL_DATA);
      this._cp = await service.getCharacteristic(CONTROL_POINT);
      this._cp.addEventListener('characteristicvaluechanged', e => this._pending?.(e.target.value));
      await this._cp.startNotifications();  // indications
      data.addEventListener('characteristicvaluechanged', e => this._data(parseTreadmillData(e.target.value)));
      await data.startNotifications();
      this.connected = true;
      await this._command(REQUEST_CONTROL);
    }

    setIncline(pct) { return this._command(encodeIncline(pct)); }
    start() { return this._command(START); }
    stop() { return this._command(STOP); }

    // One command at a time: each waits for its response (0x80, opcode, result; 1 = success).
    _command(bytes) {
      const run = async () => {
        if (!this.connected) { this.lastError = 'not connected'; return false; }
        const response = new Promise(resolve => {
          this._pending = resolve;
          setTimeout(() => resolve(null), RESPONSE_TIMEOUT_MS);
        });
        try {
          await this._cp.writeValueWithResponse(bytes);
        } catch (e) {
          this.lastError = `command ${bytes[0]}: ${e.message}`;
          return false;
        }
        const r = await response;
        this._pending = null;
        const ok = r && r.getUint8(0) === 0x80 && r.getUint8(1) === bytes[0] && r.getUint8(2) === 1;
        if (!ok) this.lastError = `command ${bytes[0]}: ` + (r ? `result ${r.getUint8(2)}` : 'no response');
        return ok;
      };
      this._queue = this._queue.then(run);
      return this._queue;
    }
  }

  // Speed changes in 0.5 km/h steps like the remote; start sets 1 km/h like the Run500.
  class SimTreadmill {
    constructor() {
      this.connected = false;
      this.lastError = null;
      this.kmh = 0;
      this.incline = 0;
      this._data = () => {};
      this._disconnect = () => {};
      this._stats = { distance: 0, kcal: 0, elapsed: 0 };
    }
    onData(cb) { this._data = cb; }
    onDisconnect(cb) { this._disconnect = cb; }

    async connect() { this.reconnect(); }
    async reconnect() {
      this.connected = true;
      clearInterval(this._timer);
      this._timer = setInterval(() => this._tick(0.2), 200);
    }
    disconnect() {  // for testing the page
      clearInterval(this._timer);
      this.connected = false;
      this._disconnect();
    }

    async setIncline(pct) { this.incline = pct; return true; }
    async start() { if (!this.kmh) this.kmh = 1; return true; }
    async stop() { this.kmh = 0; return true; }
    speedUp() { if (this.kmh) this.kmh = Math.min(this.kmh + 0.5, 16); }
    speedDown() { if (this.kmh) this.kmh = Math.max(this.kmh - 0.5, 1); }

    _tick(dt) {
      const s = this._stats;
      if (this.kmh) {
        s.distance += this.kmh / 3.6 * dt;
        s.kcal += this.kmh / 10 * dt / 10;
        s.elapsed += dt;
      }
      this._data({ speed: this.kmh / 3.6, distance: Math.floor(s.distance / 10) * 10, incline: this.incline,
                   kcal: Math.floor(s.kcal), elapsed: Math.floor(s.elapsed) });
    }
  }

  return { parseTreadmillData, encodeIncline, clampIncline, REQUEST_CONTROL, START, STOP, BleTreadmill, SimTreadmill };
})();
if (typeof module !== 'undefined') module.exports = Ftms;
