// Routes a printed circuit board around a sphere: chips, pins, traces and pads on a longitude and latitude grid.
// Pure data, no drawing, so the tests can check it in Node.
(function (root) {
  "use strict";

  const STEP = 2; // degrees per grid cell
  const COLS = 360 / STEP;
  const ROWS = 77; // latitude -76 to 76
  const MOVES = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // up, right, down, left

  function randomFrom(seed) {
    let a = seed >>> 0;
    return function next() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const wrap = (u) => ((u % COLS) + COLS) % COLS;
  const lonOf = (u) => u * STEP - 180;
  const latOf = (v) => ((ROWS - 1) / 2 - v) * STEP;
  const uOf = (lon) => wrap(Math.round((lon + 180) / STEP));
  const vOf = (lat) => Math.round((ROWS - 1) / 2 - lat / STEP);

  function makeBoard(projects, seed, parts = []) {
    const random = randomFrom(seed);
    const owner = new Int32Array(COLS * ROWS).fill(-1);
    const nets = [];
    const chips = [];
    const at = (u, v) => v * COLS + wrap(u);
    const inside = (v) => v >= 0 && v < ROWS;

    function reserve(chip) {
      for (let v = chip.v - chip.h; v <= chip.v + chip.h; v++)
        for (let u = chip.u - chip.w; u <= chip.u + chip.w; u++)
          if (inside(v)) owner[at(u, v)] = -2;
    }

    // A cell is free when it and its neighbours belong to nobody but this net.
    function free(u, v, net) {
      if (!inside(v) || owner[at(u, v)] !== -1) return false;
      for (const [du, dv] of MOVES) {
        if (!inside(v + dv)) continue;
        const other = owner[at(u + du, v + dv)];
        if (other !== -1 && other !== net) return false;
      }
      return true;
    }

    function walk(u, v, dir, length, turning, fromPin) {
      const net = nets.length;
      const path = [[u, v]];
      const mine = [at(u, v)];
      if (!fromPin && !free(u, v, net)) return null;
      if (!fromPin) owner[at(u, v)] = net;
      let straight = 0;
      while (path.length < length) {
        if (straight > 2 && random() < turning) {
          const turned = (dir + (random() < 0.5 ? 1 : 3)) % 4;
          if (free(u + MOVES[turned][0], v + MOVES[turned][1], net)) { dir = turned; straight = 0; }
        }
        let nu = u + MOVES[dir][0], nv = v + MOVES[dir][1];
        // The first step off a pin sits beside the chip, so only the cell itself has to be empty.
        const clear = fromPin && path.length === 1 ? inside(nv) && owner[at(nu, nv)] === -1 : free(nu, nv, net);
        if (!clear) {
          if (path.length === 1) break;
          const options = [(dir + 1) % 4, (dir + 3) % 4].filter((d) => free(u + MOVES[d][0], v + MOVES[d][1], net));
          if (!options.length) break;
          dir = options[Math.floor(random() * options.length)];
          straight = 0;
          nu = u + MOVES[dir][0]; nv = v + MOVES[dir][1];
        }
        u = nu; v = nv; straight++;
        owner[at(u, v)] = net;
        mine.push(at(u, v));
        path.push([u, v]);
      }
      if (path.length < 5) {
        for (const cell of mine) if (owner[cell] === net) owner[cell] = -1;
        return null;
      }
      nets.push({ path, fromPin, part: path.length > 13 && random() < 0.45 ? 4 + Math.floor(random() * (path.length - 9)) : -1 });
      return net;
    }

    for (const p of projects) {
      const chip = { id: p.id, label: p.label, note: p.note || "", u: uOf(p.lon), v: vOf(p.lat), w: 9, h: 5, main: true };
      chips.push(chip);
      reserve(chip);
    }
    for (let tries = 0; tries < 400 && chips.length < projects.length + 16; tries++) {
      const chip = { u: Math.floor(random() * COLS), v: 6 + Math.floor(random() * (ROWS - 12)), w: 3, h: 1 + Math.floor(random() * 2) };
      let clear = true;
      for (let v = chip.v - chip.h - 3; v <= chip.v + chip.h + 3; v++)
        for (let u = chip.u - chip.w - 4; u <= chip.u + chip.w + 4; u++)
          if (!inside(v) || owner[at(u, v)] !== -1) clear = false;
      if (clear) { chip.label = parts.length ? parts[chips.length % parts.length] : ""; chips.push(chip); reserve(chip); }
    }
    for (const chip of chips) {
      const gap = 2;
      for (let u = chip.u - chip.w + 1; u < chip.u + chip.w; u += gap) {
        walk(u, chip.v - chip.h, 0, 8 + Math.floor(random() * 34), 0.13, true);
        walk(u, chip.v + chip.h, 2, 8 + Math.floor(random() * 34), 0.13, true);
      }
      for (let v = chip.v - chip.h + 1; v < chip.v + chip.h; v += gap) {
        walk(chip.u - chip.w, v, 3, 8 + Math.floor(random() * 40), 0.12, true);
        walk(chip.u + chip.w, v, 1, 8 + Math.floor(random() * 40), 0.12, true);
      }
    }
    for (let i = 0; i < 2600; i++)
      walk(Math.floor(random() * COLS), Math.floor(random() * ROWS), Math.floor(random() * 4), 7 + Math.floor(random() * 26), 0.12, false);
    return { chips, nets, owner };
  }

  root.Board = { makeBoard, randomFrom, lonOf, latOf, wrap, STEP, COLS, ROWS };
  if (typeof module !== "undefined") module.exports = root.Board;
})(typeof window !== "undefined" ? window : globalThis);
