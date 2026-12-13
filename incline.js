// Elevation profile and treadmill incline plan. Plain script (no build step); also loadable from Node for experiments.
const Incline = (() => {
  const RES_M = 10;           // profile resolution
  const SMOOTH_M = 30;        // half-width of the moving average applied to the elevation profile
  const GRADE_WINDOW_M = 25;  // half-width of the window used for the instantaneous grade
  const TOLERANCE_M = 1;      // an extra incline change must improve the fit by about this much (RMS, per minimal segment)
  const MATCH_WINDOW = 200;   // how far ahead (in points) to look for the matching point of the elevation track
  const MAX_MATCH_M = 30;

  const haversine = (a, b) => {
    const R = 6371000, rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  };

  // Elevation for each point of `track` taken from `elePts` ({lat, lon, ele}), e.g. a Strava export of the same run
  // (same points, but trimmed and thinned). The search only moves forward, so loops and out-and-back routes work.
  // Points too far from the elevation track (e.g. trimmed privacy zones) get the elevation of the nearest matched point.
  function matchElevation(track, elePts) {
    const ele = new Array(track.length).fill(null);
    let j = 0;
    for (let i = 0; i < track.length; i++) {
      let best = j, bestD = Infinity;
      for (let k = j; k < Math.min(elePts.length, j + MATCH_WINDOW); k++) {
        const d = haversine(track[i], elePts[k]);
        if (d < bestD) { bestD = d; best = k; }
      }
      if (bestD <= MAX_MATCH_M) { ele[i] = elePts[best].ele; j = best; }
    }
    const first = ele.findIndex(e => e != null);
    if (first < 0) return null;
    for (let i = 0; i < ele.length; i++) if (ele[i] == null) ele[i] = i < first ? ele[first] : ele[i - 1];
    return ele;
  }

  function interp(x, xs, ys) {
    const n = xs.length;
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (xs[mid] <= x) lo = mid; else hi = mid;
    }
    const dx = xs[hi] - xs[lo];
    return dx ? ys[lo] + (x - xs[lo]) * (ys[hi] - ys[lo]) / dx : ys[lo];
  }

  // Smoothed elevation sampled every RES_M metres of route distance.
  function buildProfile(dist, ele) {
    const total = dist[dist.length - 1];
    const n = Math.max(2, Math.ceil(total / RES_M) + 1);
    const d = Array.from({ length: n }, (_, i) => Math.min(i * RES_M, total));
    const raw = d.map(x => interp(x, dist, ele));
    const w = Math.round(SMOOTH_M / RES_M);
    const e = raw.map((_, i) => {
      let s = 0, c = 0;
      for (let k = Math.max(0, i - w); k <= Math.min(n - 1, i + w); k++) { s += raw[k]; c++; }
      return s / c;
    });
    return { d, e };
  }

  const elevationAt = (p, x) => interp(x, p.d, p.e);
  const gradeAt = (p, x) => (elevationAt(p, x + GRADE_WINDOW_M) - elevationAt(p, x - GRADE_WINDOW_M)) / (2 * GRADE_WINDOW_M) * 100;

  function gain(e) {
    let g = 0;
    for (let i = 1; i < e.length; i++) g += Math.max(0, e[i] - e[i - 1]);
    return g;
  }

  // Splits the route into segments of constant incline, each at least minLen metres long, with inclines in multiples
  // of `step` (%). Returns [{start, end, grade}] covering the whole profile.
  //
  // Breakpoints are chosen by dynamic programming: each segment is the chord between two profile points, scored by the
  // squared deviation of the profile from it, plus a fixed cost per segment. Missing a summit or the start of a descent
  // is expensive, so breakpoints land on them. Bumps shorter than a segment are lost in the chords, so the climbs and
  // the descents are stretched to keep the route's total; when rounding to `step`, the rounding error is carried over
  // to the next segment.
  function planIncline(p, minLen, step) {
    const { d, e } = p, n = d.length;
    // prefix sums for the O(1) squared error of a chord
    const S = { d: [0], dd: [0], e: [0], ee: [0], de: [0] };
    for (let k = 0; k < n; k++) {
      S.d.push(S.d[k] + d[k]); S.dd.push(S.dd[k] + d[k] * d[k]);
      S.e.push(S.e[k] + e[k]); S.ee.push(S.ee[k] + e[k] * e[k]); S.de.push(S.de[k] + d[k] * e[k]);
    }
    // sum over k in [i, j] of (e_k - (a + b d_k))^2
    const cost = (i, j) => {
      const b = (e[j] - e[i]) / (d[j] - d[i]), a = e[i] - b * d[i];
      const s = (A, k0, k1) => A[k1 + 1] - A[k0];
      const c = j - i + 1;
      return s(S.ee, i, j) - 2 * a * s(S.e, i, j) - 2 * b * s(S.de, i, j)
        + a * a * c + 2 * a * b * s(S.d, i, j) + b * b * s(S.dd, i, j);
    };
    const penalty = TOLERANCE_M ** 2 * Math.max(1, minLen / RES_M);
    const best = new Array(n).fill(Infinity), prev = new Array(n).fill(-1);
    best[0] = 0;
    for (let j = 1; j < n; j++) {
      for (let i = 0; i < j && d[j] - d[i] >= minLen; i++) {
        if (best[i] === Infinity) continue;
        const c = best[i] + cost(i, j) + penalty;
        if (c < best[j]) { best[j] = c; prev[j] = i; }
      }
    }
    let cuts = [n - 1];
    if (best[n - 1] === Infinity) cuts = [0, n - 1];  // route shorter than one segment
    else while (cuts[0] !== 0) cuts.unshift(prev[cuts[0]]);

    // Climbs shorter than a segment are averaged out; stretch the climbs and the descents so that their totals match
    // the profile's (the net elevation change stays the same).
    const deltas = cuts.slice(1).map((j, k) => e[j] - e[cuts[k]]);
    const sum = sign => deltas.reduce((s, x) => s + Math.max(0, sign * x), 0);
    let profUp = 0, profDown = 0;
    for (let k = 1; k < n; k++) { const x = e[k] - e[k - 1]; if (x > 0) profUp += x; else profDown -= x; }
    const upScale = sum(1) ? profUp / sum(1) : 1, downScale = sum(-1) ? profDown / sum(-1) : 1;

    const segs = [];
    let target = 0, planned = 0;  // elevation relative to the start
    for (let k = 0; k + 1 < cuts.length; k++) {
      const len = d[cuts[k + 1]] - d[cuts[k]], delta = deltas[k];
      target += delta * (delta > 0 ? upScale : downScale);
      let grade = Math.round((target - planned) / len * 100 / step) * step;
      // the carried rounding error must not turn a descent into a climb or vice versa
      if (delta < 0) grade = Math.min(grade, 0);
      if (delta > 0) grade = Math.max(grade, 0);
      grade = +grade.toFixed(2);
      planned += grade / 100 * len;
      const last = segs[segs.length - 1];
      if (last && last.grade === grade) last.end = d[cuts[k + 1]];
      else segs.push({ start: d[cuts[k]], end: d[cuts[k + 1]], grade });
    }
    return segs;
  }

  function segmentAt(segs, x) {
    for (const s of segs) if (x < s.end) return s;
    return segs[segs.length - 1];
  }

  const planGain = segs => segs.reduce((g, s) => g + Math.max(0, s.grade / 100 * (s.end - s.start)), 0);

  return { matchElevation, buildProfile, elevationAt, gradeAt, gain, planIncline, segmentAt, planGain };
})();
if (typeof module !== 'undefined') module.exports = Incline;
