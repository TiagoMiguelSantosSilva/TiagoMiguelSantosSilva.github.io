// Draws the board from board.js as a turning planet made of text, on one canvas behind the page.
(function (root) {
  "use strict";

  const LIGHT = [" ", "╵", "╶", "└", "╷", "│", "┌", "├", "╴", "┘", "─", "┴", "┐", "┤", "┬", "┼"];
  const HEAVY = [" ", "╹", "╺", "┗", "╻", "┃", "┏", "┣", "╸", "┛", "━", "┻", "┓", "┫", "┳", "╋"];
  const N = 1, E = 2, S = 4, W = 8;
  const SHADE = " .·:-=+*#%@";
  const RAD = Math.PI / 180;
  // Colour classes, in painting order.
  const STAR = 1, FAINT = 2, MIDDLE = 3, STRONG = 4, TRACE = 5, TRACE_DIM = 6, EDGE = 7, PICTURE = 8, SIGNAL = 9, ALIVE = 10, LAND = 11, AIR = 12, NOTE = 13;
  const CLASSES = 14;

  function hash(x, y) {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  // Turns a point on the sphere so that (lon0, lat0) faces the viewer. Returns right, up and towards the viewer.
  function project(lon, lat, lon0, lat0) {
    const d = (lon - lon0) * RAD, a = lat * RAD, b = lat0 * RAD;
    return [
      Math.cos(a) * Math.sin(d),
      Math.cos(b) * Math.sin(a) - Math.sin(b) * Math.cos(a) * Math.cos(d),
      Math.sin(b) * Math.sin(a) + Math.cos(b) * Math.cos(a) * Math.cos(d),
    ];
  }

  function unproject(x, y, lon0, lat0) {
    const z = Math.sqrt(Math.max(0, 1 - x * x - y * y)), b = lat0 * RAD;
    const lat = Math.asin(Math.max(-1, Math.min(1, z * Math.sin(b) + y * Math.cos(b))));
    const lon = Math.atan2(x, z * Math.cos(b) - y * Math.sin(b));
    return [lon0 + lon / RAD, lat / RAD];
  }

  // The ring leans towards the viewer and rolls a little to one side. Gives the place on it that a screen point shows.
  const LEAN = Math.sin(19 * RAD), ROLL = -15 * RAD, COS = Math.cos(ROLL), SIN = Math.sin(ROLL), INNER = 1.2, GAP = [1.335, 1.365], OUTER = 1.5;
  function ringAt(x, y) {
    const across = x * COS + y * SIN, up = y * COS - x * SIN;
    const near = -up / LEAN, far = Math.hypot(across, near);
    if (far < INNER || far > OUTER || (far > GAP[0] && far < GAP[1])) return null;
    return { far, front: near > 0, angle: Math.atan2(near, across) };
  }

  // Smooth bumps over the sphere: above zero is land, which on this planet is a copper ground plane.
  function ground(x, y, z) {
    return Math.sin(x * 3.1 + 1.3) * Math.cos(y * 2.7 - 0.6) + Math.sin(z * 4.3 + x * 1.9) * 0.7 + Math.sin(y * 6.1 + z * 5.2) * 0.32 - 0.28;
  }

  const turnTo = (from, to) => ((((to - from) % 360) + 540) % 360) - 180;

  function createPlanet(canvas, board, options) {
    const ctx = canvas.getContext("2d");
    const { lonOf, latOf } = root.Board;
    const still = options.still;
    // The lines are turned into unit vectors once, with points between the grid cells so they stay joined when close.
    const nets = board.nets.map((net) => {
      const points = [];
      for (let i = 0; i < net.path.length - 1; i++)
        for (let k = 0; k < 4; k++) {
          const f = k / 4, a = net.path[i], b = net.path[i + 1];
          points.push(vector(lonOf(a[0] + (b[0] - a[0]) * f), latOf(a[1] + (b[1] - a[1]) * f)));
        }
      const last = net.path[net.path.length - 1];
      points.push(vector(lonOf(last[0]), latOf(last[1])));
      return { points, fromPin: net.fromPin, part: net.part * 4, middle: points[points.length >> 1], signals: [] };
    });
    const chips = board.chips.map((chip) => {
      const corners = [[-chip.w, -chip.h], [chip.w, -chip.h], [chip.w, chip.h], [-chip.w, chip.h], [-chip.w, -chip.h]];
      const points = [];
      for (let i = 0; i < 4; i++) {
        const steps = Math.max(Math.abs(corners[i + 1][0] - corners[i][0]), Math.abs(corners[i + 1][1] - corners[i][1])) * 4;
        for (let k = 0; k < steps; k++) {
          const f = k / steps;
          points.push(vector(lonOf(chip.u + corners[i][0] + (corners[i + 1][0] - corners[i][0]) * f), latOf(chip.v + corners[i][1] + (corners[i + 1][1] - corners[i][1]) * f)));
        }
      }
      points.push(points[0]);
      return { ...chip, points, lon: lonOf(chip.u), lat: latOf(chip.v) };
    });

    function vector(lon, lat) {
      const a = lat * RAD, d = lon * RAD;
      return [Math.cos(a) * Math.cos(d), Math.cos(a) * Math.sin(d), Math.sin(a)];
    }

    let width = 0, height = 0, cw = 8, rh = 16, cols = 0, rows = 0, size = 13;
    let glyphs = [], kind = new Uint8Array(0), links = new Uint8Array(0), body = new Uint8Array(0), owner = new Int32Array(0);
    const view = { lon: -30, lat: 8, x: 0.7, y: 0.5, r: 0.44, night: 0, show: 0, ring: 1 };
    const goal = { ...view, id: null };
    const spin = { lon: 0, lat: 0, speed: 0, idle: 0 };
    let picture = null, even = true, clock = 0, last = 0, timer = 0, nextSignal = 0.6;

    function resize() {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth; height = window.innerHeight;
      size = width < 700 ? 9 : width < 1500 ? 11 : 13;
      canvas.width = width * ratio; canvas.height = height * ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.font = `${size}px "Cascadia Mono", Consolas, Menlo, "DejaVu Sans Mono", monospace`;
      ctx.textBaseline = "top";
      cw = ctx.measureText("─".repeat(50)).width / 50 || size * 0.6;
      // Some phones borrow the drawing characters from another font, with other widths. Then each one is placed by hand.
      even = [..." ┏╵●≈═@"].every((glyph) => Math.abs(ctx.measureText(glyph).width - cw) < 0.1);
      rh = Math.round(size * 1.17);
      cols = Math.ceil(width / cw) + 1; rows = Math.ceil(height / rh) + 1;
      glyphs = new Array(cols * rows); kind = new Uint8Array(cols * rows);
      links = new Uint8Array(cols * rows); body = new Uint8Array(cols * rows); owner = new Int32Array(cols * rows);
      draw();
    }

    function set(c, r, glyph, colour) {
      if (c < 0 || r < 0 || c >= cols || r >= rows) return;
      glyphs[r * cols + c] = glyph; kind[r * cols + c] = colour;
    }

    // Joins two cells with a line that only runs along rows and columns, the way box characters do.
    function join(c0, r0, c1, r1, id) {
      while (c0 !== c1 || r0 !== r1) {
        const dc = Math.sign(c1 - c0), dr = dc ? 0 : Math.sign(r1 - r0);
        link(c0, r0, dc ? (dc > 0 ? E : W) : dr > 0 ? S : N, id);
        c0 += dc; r0 += dr;
        link(c0, r0, dc ? (dc > 0 ? W : E) : dr > 0 ? N : S, id);
      }
    }
    function link(c, r, bit, id) {
      if (c < 0 || r < 0 || c >= cols || r >= rows) return;
      const i = r * cols + c;
      if (owner[i] === 0) { owner[i] = id; links[i] = 0; }
      if (owner[i] === id) links[i] |= bit;
    }

    function line(points, id, table, colourAt) {
      const a = view.lat * RAD, b = view.lon * RAD;
      const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      const cx = view.x * width, cy = view.y * height, R = radius();
      let before = null;
      const cells = [];
      for (let i = 0; i < points.length; i++) {
        const [px, py, pz] = points[i];
        const forward = px * cb + py * sb, right = py * cb - px * sb;
        const z = forward * ca + pz * sa, up = pz * ca - forward * sa;
        if (z < 0.16) { before = null; continue; }
        const c = Math.floor((cx + right * R) / cw), r = Math.floor((cy - up * R) / rh);
        if (before && (before[0] !== c || before[1] !== r)) join(before[0], before[1], c, r, id);
        if (!before || before[0] !== c || before[1] !== r) cells.push([c, r, i, z, right, up]);
        before = [c, r];
      }
      for (const [c, r, i, z, right, up] of cells) {
        if (c < 0 || r < 0 || c >= cols || r >= rows || owner[r * cols + c] !== id) continue;
        set(c, r, table[links[r * cols + c]] || " ", colourAt(i, z, right, up));
      }
      // Corner cells that a join passed through carry a link but no point of their own.
      for (let k = 1; k < cells.length; k++) {
        const [c0, r0, i] = cells[k - 1], [c1, r1] = cells[k];
        if (Math.abs(c1 - c0) + Math.abs(r1 - r0) < 2 || cells[k][2] - i > 8) continue;
        const from = Math.min(c0, c1), to = Math.max(c0, c1), top = Math.min(r0, r1), low = Math.max(r0, r1);
        for (let c = from; c <= to; c++) fill(c, r0, id, table, colourAt, cells[k]);
        for (let r = top; r <= low; r++) fill(c1, r, id, table, colourAt, cells[k]);
      }
      return cells;
    }
    function fill(c, r, id, table, colourAt, cell) {
      if (c < 0 || r < 0 || c >= cols || r >= rows) return;
      const i = r * cols + c;
      if (owner[i] === id) set(c, r, table[links[i]], colourAt(cell[2], cell[3], cell[4], cell[5]));
    }

    const radius = () => view.r * (width <= 900 ? Math.min(width, height * 0.85) : Math.min(height, width * 0.62));

    function draw() {
      const cx = view.x * width, cy = view.y * height, R = radius();
      kind.fill(0); owner.fill(0); links.fill(0); body.fill(0); picture = null;
      // By day the light comes over the viewer's left shoulder. At night it goes behind and leaves a thin crescent.
      const n = view.night;
      const lx = -0.5 + n * 1.32, ly = 0.55 - n * 0.1, lz = 0.67 - n * 1.12;
      const ll = Math.hypot(lx, ly, lz);
      const lit = (x, y, z) => (x * lx + y * ly + z * lz) / ll;
      const drift = Math.floor(view.lon * 0.25), quiet = options.quiet();
      const cb = Math.cos(view.lon * RAD), sb = Math.sin(view.lon * RAD), ca = Math.cos(view.lat * RAD), sa = Math.sin(view.lat * RAD);
      for (let r = 0; r < rows; r++) {
        const y = (cy - (r + 0.5) * rh) / R;
        for (let c = 0; c < cols; c++) {
          const x = ((c + 0.5) * cw - cx) / R, d = x * x + y * y;
          if (d >= 1) {
            if (d < 1.17) {
              // A thin sky, only where the light falls.
              const edge = Math.sqrt(d), sky = lit(x / edge, y / edge, n > 0.5 ? 0.35 : 0) * (1 - (edge - 1) / 0.085);
              if (sky > 0.12 + hash(c, r) * 0.3) set(c, r, sky > 0.55 ? ":" : "·", AIR);
              continue;
            }
            if ((c + 0.5) * cw < quiet) continue;
            const h = hash(c + drift, r);
            if (h < 0.006 + n * 0.007) {
              const twinkle = Math.sin(clock * 0.9 + h * 9000);
              set(c, r, h < 0.0012 ? "+" : h < 0.0028 && twinkle > 0.2 ? "*" : "·", STAR);
            }
            continue;
          }
          const z = Math.sqrt(1 - d), light = lit(x, y, z);
          // Ink darkens the shadow by day. At night the characters are the light itself.
          let tone = n > 0.5 ? Math.max(0, light) * 1.15 + 0.05 : Math.pow(1 - Math.max(0, light), 1.35) * 1.02 - 0.03;
          tone += (hash(c, r) - 0.5) * 0.1;
          const step = Math.max(0, Math.min(SHADE.length - 1, Math.floor(tone * SHADE.length)));
          const forward = z * ca - y * sa, gx = forward * cb - x * sb, gy = forward * sb + x * cb, gz = y * ca + z * sa;
          const height = ground(gx, gy, gz);
          if (height > 0 && step < 7) set(c, r, height < 0.07 ? "%" : step > 4 ? "x" : (c + r) % 2 ? "/" : n > 0.5 ? "." : "·", LAND);
          else if (step) set(c, r, SHADE[step], step < 4 ? FAINT : step < 6 ? MIDDLE : STRONG);
        }
      }
      let id = 0;
      // Chips go first, so no line can run over their edge.
      for (const chip of chips) {
        const [x, y, z] = project(chip.lon, chip.lat, view.lon, view.lat);
        id++;
        const room = (chip.w * 4 * RAD * R) / cw; // the chip's width on screen, in characters
        if (z < 0.05 || (!chip.main && room < 5)) continue;
        line(chip.points, id, HEAVY, () => EDGE);
        clearChip(chip, id, x, y, cx, cy, R);
        if (z > 0.4 && (chip.h * 4 * RAD * R) / rh >= 3) pins(chip, x, y, cx, cy, R);
        if (chip.label && z > 0.35 && chip.label.length + 2 < room * Math.cos(turnTo(view.lon, chip.lon) * RAD)) label(chip, Math.round((cx + x * R) / cw), Math.floor((cy - y * R) / rh));
      }
      for (const net of nets) {
        id++;
        const m = net.middle, b = view.lon * RAD, a = view.lat * RAD;
        if ((m[0] * Math.cos(b) + m[1] * Math.sin(b)) * Math.cos(a) + m[2] * Math.sin(a) < -0.45) continue;
        const cells = line(net.points, id, LIGHT, (i, z, right, up) => {
          for (const s of net.signals) if (i <= s.at && i > s.at - 22) return SIGNAL;
          return z < 0.42 || (n < 0.5 && lit(right, up, z) < 0.12) ? TRACE_DIM : TRACE;
        });
        const end = cells[cells.length - 1];
        if (end && end[2] === net.points.length - 1 && owner[end[1] * cols + end[0]] === id)
          set(end[0], end[1], "o", net.signals.some((s) => s.at >= net.points.length - 2) ? SIGNAL : end[3] < 0.42 ? TRACE_DIM : TRACE);
        if (net.part > 0) component(net, id, cells);
      }
      drawRing(cx, cy, R);
      drawMoon(cx, cy, R, lit);
      drawSatellite(cx, cy, R);
      paint();
    }

    // Short legs along the top and bottom of a chip, a frame inside it, and the dot that marks its first pin.
    function pins(chip, x, y, cx, cy, R) {
      const half = chip.w * 2 * RAD * R * 1.15, c0 = Math.max(1, Math.floor((cx + x * R - half) / cw)), c1 = Math.min(cols - 2, Math.ceil((cx + x * R + half) / cw));
      const middle = Math.round((cy - y * R) / rh), tall = Math.ceil((chip.h * 2 * RAD * R * 1.35) / rh);
      const inside = (c, r) => r >= 0 && r < rows && body[r * cols + c];
      for (let c = c0; c <= c1; c++) {
        if (c % 3) continue;
        let top = -1, low = -1;
        for (let r = middle - tall; r <= middle + tall; r++) if (inside(c, r)) { if (top < 0) top = r; low = r; }
        if (top < 1 || low < 0 || low > rows - 2) continue;
        set(c, top - 1, "╻", EDGE); set(c, low + 1, "╹", EDGE);
      }
      if (!chip.main || (chip.w * 4 * RAD * R) / cw < 24 || (chip.id === goal.id && view.show > 0.02)) return;
      const c = Math.round((cx + x * R - chip.w * 2 * RAD * R * 0.86) / cw), r = Math.round((cy - y * R - chip.h * 2 * RAD * R * 0.7) / rh);
      if (c > 0 && c < cols && inside(c, r) && inside(c - 1, r)) set(c, r, "o", NOTE);
    }

    // A resistor sits on some traces, where they run level for long enough to hold it.
    function component(net, id, cells) {
      const cell = cells.find((k) => k[2] >= net.part);
      if (!cell || cell[3] < 0.5) return;
      const [c, r] = cell;
      if (c < 2 || c > cols - 3 || r < 0 || r >= rows) return;
      for (let i = c - 2; i <= c + 2; i++) if (owner[r * cols + i] !== id || links[r * cols + i] !== (E | W)) return;
      set(c - 1, r, "[", EDGE); set(c, r, "=", EDGE); set(c + 1, r, "]", EDGE);
    }

    function drawRing(cx, cy, R) {
      if (view.ring < 0.02) return;
      const reach = R * OUTER, tall = R * 0.68; // leaning, the ring is far less tall than it is wide
      const low = Math.max(0, Math.floor((cy - tall) / rh)), high = Math.min(rows - 1, Math.ceil((cy + tall) / rh));
      const left = Math.max(0, Math.floor((cx - reach) / cw)), right = Math.min(cols - 1, Math.ceil((cx + reach) / cw));
      for (let r = low; r <= high; r++)
        for (let c = left; c <= right; c++) {
          const x = ((c + 0.5) * cw - cx) / R, y = (cy - (r + 0.5) * rh) / R;
          const at = ringAt(x, y), i = r * cols + c;
          if (hash(c, r + 91) > view.ring) continue;
          // An empty edge, also between the two bands, keeps the ring clear of the board behind it.
          if (!at) { if (x * x + y * y < 1.02 && (ringAt(x, y - 0.03)?.front || ringAt(x, y + 0.03)?.front)) { kind[i] = 0; body[i] = 0; } continue; }
          if (!at.front && x * x + y * y < 1) continue;
          const lane = Math.floor((at.far - INNER) * 26);
          const place = Math.floor((at.angle / (2 * Math.PI) + 1) * 260 + clock * (3.4 - lane * 0.25));
          const bit = hash(place, lane), packet = hash(Math.floor(place / 9), lane + 40) > 0.94;
          // The planet's shadow falls across the far side of the ring.
          const dark = !at.front && Math.abs(x + 0.25 - view.night * 0.6) < 0.75;
          body[i] = 0;
          set(c, r, bit < 0.16 ? "·" : bit < 0.58 ? "0" : "1", packet ? SIGNAL : dark ? FAINT : at.far > GAP[1] ? (at.front ? STRONG : MIDDLE) : at.front ? TRACE : TRACE_DIM);
        }
    }

    const hidden = (x, y, near) => near < 0 && (x * x + y * y < 1 || (view.ring > 0.02 && ringAt(x, y)?.front));

    function drawMoon(cx, cy, R, lit) {
      if (view.ring < 0.3) return;
      const turn = clock * 0.16 + 2.5, mx = Math.cos(turn) * 1.2, my = 0.42 + Math.sin(turn) * 0.62, near = Math.sin(turn), size = 0.125;
      const x0 = Math.floor((cx + (mx - size) * R) / cw), x1 = Math.ceil((cx + (mx + size) * R) / cw);
      const y0 = Math.floor((cy - (my + size) * R) / rh), y1 = Math.ceil((cy - (my - size) * R) / rh);
      for (let r = y0; r <= y1; r++)
        for (let c = x0; c <= x1; c++) {
          const x = ((c + 0.5) * cw - cx) / R, y = (cy - (r + 0.5) * rh) / R;
          const u = (x - mx) / size, v = (y - my) / size, d = u * u + v * v;
          if (d >= 1 || c < 0 || r < 0 || c >= cols || r >= rows || hidden(x, y, near)) continue;
          const light = Math.max(0, lit(u, v, Math.sqrt(1 - d)));
          const crater = Math.hypot(u + 0.3, v - 0.25) < 0.26 || Math.hypot(u - 0.35, v + 0.3) < 0.2;
          const tone = (view.night > 0.5 ? 0.25 + light * 0.8 : 0.95 - light * 0.75) + (crater ? 0.18 : 0);
          body[r * cols + c] = 0;
          set(c, r, SHADE[Math.max(1, Math.min(SHADE.length - 1, Math.floor(tone * 9)))], STRONG);
        }
    }

    function drawSatellite(cx, cy, R) {
      if (view.ring < 0.3 || R < 150) return;
      const turn = -clock * 0.3 + 0.6, x = Math.cos(turn) * 1.16, near = Math.sin(turn), y = -0.35 * Math.cos(turn) - near * 0.5;
      const c = Math.round((cx + x * R) / cw), r = Math.round((cy - y * R) / rh);
      ["  .  ", "  |  ", "[##]-(o)-[##]", "  ^  "].forEach((text, j) => {
        for (let i = 0; i < text.length; i++) {
          const at = c - (text.length >> 1) + i;
          if (text[i] === " " || hidden(((at + 0.5) * cw - cx) / R, (cy - (r + j - 1.5) * rh) / R, near)) continue;
          if (at >= 0 && at < cols && r + j - 2 >= 0 && r + j - 2 < rows) body[(r + j - 2) * cols + at] = 0;
          set(at, r + j - 2, text[i], text[i] === "." && Math.floor(clock * 2) % 2 ? SIGNAL : EDGE);
        }
      });
    }

    function clearChip(chip, id, x, y, cx, cy, R) {
      const half = chip.w * 2 * RAD * R, tall = chip.h * 2 * RAD * R;
      const c0 = Math.floor((cx + x * R - half * 1.1) / cw), c1 = Math.ceil((cx + x * R + half * 1.1) / cw);
      const r0 = Math.floor((cy - y * R - tall * 1.3) / rh), r1 = Math.ceil((cy - y * R + tall * 1.3) / rh);
      for (let r = Math.max(0, r0); r <= Math.min(rows - 1, r1); r++)
        for (let c = Math.max(0, c0); c <= Math.min(cols - 1, c1); c++) {
          const px = ((c + 0.5) * cw - cx) / R, py = (cy - (r + 0.5) * rh) / R;
          if (owner[r * cols + c] === id) { body[r * cols + c] = 1; continue; }
          if (px * px + py * py >= 1) continue;
          const [lon, lat] = unproject(px, py, view.lon, view.lat);
          if (Math.abs(turnTo(chip.lon, lon)) < chip.w * 2 && Math.abs(lat - chip.lat) < chip.h * 2) {
            kind[r * cols + c] = 0; owner[r * cols + c] = -1; body[r * cols + c] = 1;
          }
        }
    }

    function label(chip, c, r) {
      if (chip.main && chip.id === goal.id && view.show > 0.02) {
        picture = { rows: options.pictures[chip.id](clock), x: (c + 0.5) * cw, y: (r + 0.5) * rh, room: chip.w * 4 * RAD * radius() * 0.86 };
        return;
      }
      const print = (text, row, colour) => { for (let i = 0; i < text.length; i++) set(c - (text.length >> 1) + i, row, text[i], colour); };
      const noted = chip.note && (chip.h * 4 * RAD * radius()) / rh >= 5 && chip.note.length + 2 < (chip.w * 4 * RAD * radius()) / cw * Math.cos(turnTo(view.lon, chip.lon) * RAD);
      print(chip.label, noted ? r - 1 : r, PICTURE);
      if (noted) print(chip.note, r + 1, NOTE);
    }

    function write(text, x, y, step) {
      if (even) { ctx.fillText(text, x, y); return; }
      [...text].forEach((glyph, i) => { if (glyph !== " ") ctx.fillText(glyph, x + i * step, y); });
    }

    // The picture is set in larger type than the planet, sized to fill its chip.
    function paintPicture(colours) {
      const wide = picture.rows[0].length, k = picture.room / (wide * cw);
      ctx.save();
      ctx.font = ctx.font.replace(/[\d.]+px/, `${size * k}px`);
      const top = picture.y - (picture.rows.length * rh * k) / 2, left = picture.x - picture.room / 2;
      picture.rows.forEach((text, j) => {
        let plain = "", alive = "";
        [...text].forEach((glyph, i) => {
          const seen = hash(i, j) < view.show ? glyph : " ";
          const bright = seen === "●" || seen === "@" || seen === "♦";
          plain += bright ? " " : seen; alive += bright ? seen : " ";
        });
        ctx.fillStyle = colours[PICTURE]; write(plain, left, top + j * rh * k, cw * k);
        ctx.fillStyle = colours[ALIVE]; write(alive, left, top + j * rh * k, cw * k);
      });
      ctx.restore();
    }

    function paint() {
      ctx.clearRect(0, 0, width, height);
      const colours = options.colours(view.night);
      ctx.fillStyle = colours[0];
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) {
          if (!body[r * cols + c]) continue;
          const from = c;
          while (c < cols && body[r * cols + c]) c++;
          ctx.fillRect(from * cw, r * rh, (c - from) * cw + 0.5, rh + 0.5);
        }
      // One pass notes where each colour starts and ends in a row, so only colours that are there get drawn.
      const first = new Int16Array(CLASSES * rows).fill(-1), end = new Int16Array(CLASSES * rows);
      for (let r = 0, i = 0; r < rows; r++)
        for (let c = 0; c < cols; c++, i++) {
          const k = kind[i] * rows + r;
          if (first[k] < 0) first[k] = c;
          end[k] = c;
        }
      for (let k = 1; k < CLASSES; k++) {
        ctx.fillStyle = colours[k];
        for (let r = 0; r < rows; r++) {
          const from = first[k * rows + r];
          if (from < 0) continue;
          let text = "";
          for (let c = from; c <= end[k * rows + r]; c++) text += kind[r * cols + c] === k ? glyphs[r * cols + c] : " ";
          write(text, from * cw, r * rh, cw);
        }
      }
      if (picture) paintPicture(colours);
    }

    function signalFrom(lon, lat, reach) {
      const v = vector(lon, lat);
      let sent = 0;
      for (const net of nets) {
        const p = net.points[0];
        const far = Math.acos(Math.max(-1, Math.min(1, v[0] * p[0] + v[1] * p[1] + v[2] * p[2]))) / RAD;
        if (far < reach && (still || net.signals.length < 2)) { net.signals = still ? [{ at: 22 }] : [...net.signals, { at: -far * 2.4 }]; sent++; }
        else if (still) net.signals = [];
      }
      if (still) draw();
      return sent;
    }

    function advance(dt) {
      clock += dt;
      const ease = 1 - Math.exp(-dt * 3.2);
      if (goal.id === null && !drag) { goal.lon += dt * 2.2; }
      if (!drag) {
        spin.lon += spin.speed * dt; spin.speed *= Math.exp(-dt * 2.4);
        spin.idle += dt;
        if (goal.id !== null && spin.idle > 4) { spin.lon *= 1 - ease; spin.lat *= 1 - ease; }
        else if (goal.id === null) spin.lat *= Math.exp(-dt * 0.5);
      }
      const wasFar = Math.abs(turnTo(view.lon, goal.lon + spin.lon));
      view.lon += turnTo(view.lon, goal.lon + spin.lon) * (drag ? 0.6 : ease);
      view.lat += (goal.lat + spin.lat - view.lat) * (drag ? 0.6 : ease);
      for (const key of ["x", "y", "r", "night", "ring"]) view[key] += (goal[key] - view[key]) * ease;
      if (Math.abs(goal.night - view.night) < 0.004) view.night = goal.night;
      // Turned away, the chip shows its name again, because a flat picture would hang over its edge.
      const ready = goal.id !== null && wasFar < 14 && Math.hypot(spin.lon, spin.lat) < 14 && Math.abs(goal.r - view.r) < 0.08;
      view.show = Math.max(0, Math.min(1, view.show + (ready ? dt * 1.5 : -dt * 4)));
      nextSignal -= dt;
      if (nextSignal < 0) {
        nextSignal = 0.35 + Math.random() * 0.6;
        for (let i = 0; i < 3; i++) nets[Math.floor(Math.random() * nets.length)].signals.push({ at: 0 });
      }
      for (const net of nets) {
        for (const s of net.signals) s.at += dt * 58;
        if (net.signals.length) net.signals = net.signals.filter((s) => s.at < net.points.length + 24);
      }
    }

    function tick(now) {
      timer = requestAnimationFrame(tick);
      // Twenty pictures a second while it turns, ten once it rests on a project: enough for text, light on the processor.
      const resting = !drag && Math.abs(spin.lon) < 0.05 && (goal.id !== null ? view.show === 1 : view.r < 0.2 && Math.abs(goal.r - view.r) < 0.01);
      if (now - last < (resting ? 96 : 48)) return;
      const dt = Math.min(0.25, (now - last) / 1000); last = now;
      advance(dt); draw();
    }

    // With reduced motion there is no loop: each change jumps straight to its end.
    function settle() {
      Object.assign(view, { lat: goal.lat + spin.lat, x: goal.x, y: goal.y, r: goal.r, night: goal.night, ring: goal.ring, show: goal.id && Math.hypot(spin.lon, spin.lat) < 14 ? 1 : 0 });
      view.lon = goal.lon + spin.lon;
      draw();
    }

    function look(target) {
      if (target.id !== goal.id) { spin.lon = 0; spin.lat = 0; spin.speed = 0; view.show = 0; if (goal.id === null || target.id === null) goal.lon = view.lon; }
      const chip = chips.find((c) => c.main && c.id === target.id);
      Object.assign(goal, target, chip ? { lon: chip.lon, lat: chip.lat } : {});
      if (still) settle();
    }

    function hit(px, py) {
      const x = (px - view.x * width) / radius(), y = (view.y * height - py) / radius();
      if (x * x + y * y >= 1) return null;
      const [lon, lat] = unproject(x, y, view.lon, view.lat);
      const chip = chips.find((c) => c.main && Math.abs(turnTo(c.lon, lon)) < c.w * 2 && Math.abs(lat - c.lat) < c.h * 2);
      return { lon, lat, chip: chip ? chip.id : null };
    }

    let drag = null;
    function press(px, py) { if (hit(px, py)) { drag = { px, py, moved: 0 }; spin.speed = 0; return true; } return false; }
    function move(px, py, dt) {
      if (!drag) return;
      const scale = 57 / radius(), dx = (px - drag.px) * scale, dy = (py - drag.py) * scale;
      drag.moved += Math.abs(px - drag.px) + Math.abs(py - drag.py); drag.px = px; drag.py = py;
      turn(-dx, dy);
      spin.speed = Math.max(-160, Math.min(160, -dx / Math.max(0.008, dt)));
    }
    function release() {
      const moved = drag ? drag.moved : 0;
      drag = null; spin.idle = 0;
      return moved;
    }
    function turn(dLon, dLat) {
      spin.lon += dLon;
      spin.lat = Math.max(-50 - goal.lat, Math.min(50 - goal.lat, spin.lat + dLat));
      spin.idle = 0;
      if (still) settle();
    }

    function start() { if (!still && !timer) { last = performance.now(); timer = requestAnimationFrame(tick); } }
    function stop() { cancelAnimationFrame(timer); timer = 0; }

    return { resize, look, settle, hit, press, move, release, turn, signalFrom, start, stop, draw, view };
  }

  root.Planet = { createPlanet, project, unproject, turnTo, ringAt, LIGHT };
  if (typeof module !== "undefined") module.exports = root.Planet;
})(typeof window !== "undefined" ? window : globalThis);
