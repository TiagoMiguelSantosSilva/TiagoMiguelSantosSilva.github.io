// The small moving text pictures shown on each project's chip. Each takes a time in seconds and returns rows of text.
(function (root) {
  "use strict";

  const WIDE = 38, TALL = 11;

  function blank() { return Array.from({ length: TALL }, () => Array(WIDE).fill(" ")); }
  function put(rows, x, y, text) {
    for (let i = 0; i < text.length; i++)
      if (rows[y] && x + i >= 0 && x + i < WIDE && text[i] !== "`") rows[y][x + i] = text[i];
  }
  const done = (rows) => rows.map((r) => r.join(""));

  function boat(t) {
    const rows = blank();
    const bob = Math.sin(t * 1.3) > 0.35 ? 1 : 0;
    const hull = [
      "`````````````|```````",
      "`````````____|___````",
      "````````|_o__o___|```",
      "\\-------------------/",
      "`\\_________________/`",
    ];
    for (let x = 0; x < WIDE; x++) {
      const y = 6 + Math.round(Math.sin(x * 0.42 - t * 1.8) * 0.6);
      rows[y][x] = "~";
      if (Math.sin(x * 0.9 + t) > 0.72) rows[8][x] = "~";
      if (Math.sin(x * 0.6 - t * 0.7 + 2) > 0.86) rows[10][x] = "~";
    }
    hull.forEach((line, i) => put(rows, 8, 1 + bob + i, line));
    for (let i = 0; i < 5; i++) {
      const x = 11 + i * 3;
      put(rows, x, 6 + bob, "|");
      put(rows, x, 7 + bob, Math.floor(t * 2) % 5 === i ? "●" : "o");
    }
    return done(rows);
  }

  function map(t) {
    const rows = blank();
    for (let y = 0; y < TALL; y++)
      for (let x = 0; x < WIDE; x++) {
        const middle = 18 + Math.sin(y * 0.55) * 8 + Math.sin(y * 0.23 + 1) * 4;
        const far = Math.abs(x - middle);
        if (far < 4.6) rows[y][x] = Math.sin(x * 0.7 + y * 1.9 - t * 2) > 0.55 ? "≈" : "~";
        else if ((x * 7 + y * 13) % 11 === 0) rows[y][x] = ".";
      }
    [[24, 2], [15, 6], [9, 9]].forEach(([x, y], i) => {
      const ring = Math.floor(t * 1.2 + i) % 3 === 0;
      put(rows, x - 2, y, ring ? "[ ● ]" : " [●] ");
    });
    return done(rows);
  }

  const ROOMS = [
    "┌───────────┐      ┌─────────────────┐",
    "│           │      │                 │",
    "│           └──────┘        ♦        │",
    "│                                    │",
    "│           ┌──────┐                 │",
    "│           │      │                 │",
    "└────┐ ┌────┘      └──────┐ ┌────────┘",
    "     │ │                  │ │         ",
    "┌────┘ └──────────────────┘ └────────┐",
    "│                                  ∩ │",
    "└────────────────────────────────────┘",
  ];
  const STEPS = [[3, 3], [22, 3], [27, 3], [27, 9], [6, 9], [6, 3], [3, 3]];

  function dungeon(t) {
    let far = (t * 4) % 60, x = 3, y = 3;
    for (let i = 1; i < STEPS.length; i++) {
      const [ax, ay] = STEPS[i - 1], [bx, by] = STEPS[i];
      const long = Math.abs(bx - ax) + Math.abs(by - ay);
      const part = Math.min(1, far / long);
      x = Math.round(ax + (bx - ax) * part); y = Math.round(ay + (by - ay) * part);
      if (far <= long) break;
      far -= long;
    }
    const rows = ROOMS.map((line, r) => [...line].map((c, i) => {
      const away = Math.hypot((i - x) / 2, r - y);
      if (away < 4.4) return c === " " ? "·" : c;
      return away < 7 || c !== " " && (i + r) % 2 ? c : " ";
    }));
    rows[y][x] = "@";
    return done(rows);
  }

  function dials(t) {
    const rows = blank();
    const needles = ["\\", "|", "/"];
    [1, 14, 27].forEach((x, i) => {
      const needle = needles[Math.round(1 + Math.sin(t * (0.8 + i * 0.3) + i * 2))];
      put(rows, x, 2, "``.-----.``");
      put(rows, x, 3, "`/  ' '  \\`");
      put(rows, x, 4, "|    " + needle + "    |");
      put(rows, x, 5, "|    o    |");
      put(rows, x, 6, "`\\       /`");
      put(rows, x, 7, "``'-----'``");
    });
    put(rows, 12, 4, "══"); put(rows, 12, 5, "══"); put(rows, 25, 4, "══"); put(rows, 25, 5, "══");
    put(rows, 6, 8, "║"); put(rows, 32, 8, "║");
    put(rows, 6, 9, "╚" + "═".repeat(25) + "╝");
    put(rows, 7 + Math.floor((t * 9) % 25), 9, "●");
    return done(rows);
  }

  root.Pictures = { boat, map, dungeon, dials, WIDE, TALL };
  if (typeof module !== "undefined") module.exports = root.Pictures;
})(typeof window !== "undefined" ? window : globalThis);
