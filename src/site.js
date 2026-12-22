// Joins the page to the planet: which chip each section looks at, day and night, mouse, touch and keyboard.
(function () {
  "use strict";

  const PROJECTS = [
    { id: "boat", note: "ARDUINO + C++", label: "WATER BOAT", lon: -20, lat: 12 },
    { id: "map", note: "LARAVEL", label: "H2O ANALYTICS", lon: 48, lat: -10 },
    { id: "dungeon", note: "PYTHON", label: "THE DUNGEON", lon: 128, lat: 14 },
    { id: "dials", note: "RUST", label: "AGENT DASHBOARD", lon: -112, lat: -12 },
  ];
  // Real parts from the boat, printed on the small chips.
  const PARTS = ["DS3231", "SIM808", "18B20", "FS-iA6", "EC10", "pH", "SD", "2560", "GPS", "ESC", "SERVO", "CR2032", "4.7k", "iBUS", "RTC", "NTU"];
  const DAY = ["#23233a", "#a3a1ad", "#c9c6cc", "#918f9f", "#54536a", "#a54a1b", "#c98a68", "#23233a", "#faf8f3", "#0b7f60", "#7fe3bb", "#d9a98c", "#b9b7cf", "#a9a8c4"];
  const NIGHT = ["#23274b", "#8c8fb8", "#3a3f6b", "#6b71a6", "#b9bfe8", "#eda566", "#8d6650", "#f1eee6", "#f1eee6", "#8df0c4", "#8df0c4", "#5d4a5c", "#7f8fe0", "#a5a9d6"];

  const canvas = document.getElementById("planet");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const phone = () => innerWidth <= 900;
  let mixed = null;

  function mix(a, b, f) {
    let out = "#";
    for (let i = 1; i < 7; i += 2) {
      const x = parseInt(a.slice(i, i + 2), 16), y = parseInt(b.slice(i, i + 2), 16);
      out += Math.round(x + (y - x) * f).toString(16).padStart(2, "0");
    }
    return out;
  }
  function colours(night) {
    if (!mixed || mixed.night !== night) mixed = { night, list: DAY.map((c, i) => mix(c, NIGHT[i], night)) };
    return mixed.list;
  }

  const planet = Planet.createPlanet(canvas, Board.makeBoard(PROJECTS, 20261221, PARTS), {
    still, colours,
    pictures: { boat: Pictures.boat, map: Pictures.map, dungeon: Pictures.dungeon, dials: Pictures.dials },
    quiet: () => (phone() ? 0 : document.querySelector(".hero .words").getBoundingClientRect().right + 20),
  });

  const sections = [...document.querySelectorAll("[data-look]")];
  let current = "";

  function lookFor(name) {
    const night = ["dungeon", "dials", "about", "far"].includes(name) ? 1 : 0;
    const small = phone();
    // The ring is one and a half times as wide as the planet. Its far end may leave the window on the right.
    if (name === "home") return { id: null, night, ring: 1, lat: 10, x: small ? 0.5 : 0.755, y: small ? 0.27 : 0.53, r: small ? 0.3 : Math.min(0.4, room(".hero", 0.755, 30) / 1.47) };
    if (name === "about") return { id: null, night, ring: 1, lat: -16, x: small ? 0.5 : 0.75, y: small ? 0.28 : 0.53, r: small ? 0.29 : 0.3 };
    if (name === "far") return { id: null, night, ring: 1, lat: 10, x: small ? 0.5 : 0.74, y: small ? 0.28 : 0.46, r: small ? 0.14 : 0.12 };
    if (small) return { id: name, night, ring: 0, x: 0.5, y: 0.29, r: 0.92 };
    return { id: name, night, ring: 0, x: 0.76, y: 0.53, r: room("#boat", 0.76, 48) };
  }

  // The largest planet centred at x whose edge stays clear of a section's words.
  function room(section, x, gap) {
    const right = document.querySelector(section + " .words").getBoundingClientRect().right;
    return Math.max(120, x * innerWidth - right - gap) / Math.min(innerHeight, innerWidth * 0.62);
  }

  function follow(force) {
    const middle = innerHeight * 0.55;
    const now = sections.find((s) => s.getBoundingClientRect().bottom > middle) || sections[sections.length - 1];
    if (now.dataset.look === current && !force) return;
    current = now.dataset.look;
    const look = lookFor(current);
    document.documentElement.classList.toggle("night", look.night === 1);
    planet.look(look);
  }

  let moved = 0;
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || !e.isPrimary || !planet.press(e.clientX, e.clientY)) return;
    canvas.setPointerCapture(e.pointerId); moved = e.timeStamp;
    canvas.style.cursor = "grabbing";
  });
  canvas.addEventListener("pointermove", (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) {
      planet.move(e.clientX, e.clientY, (e.timeStamp - moved) / 1000); moved = e.timeStamp;
      return;
    }
    const at = planet.hit(e.clientX, e.clientY);
    canvas.style.cursor = !at ? "" : at.chip && at.chip !== current ? "pointer" : "grab";
  });
  canvas.addEventListener("pointerup", (e) => {
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    canvas.releasePointerCapture(e.pointerId);
    canvas.style.cursor = "";
    if (planet.release() > 6) return;
    const at = planet.hit(e.clientX, e.clientY);
    if (!at) return;
    planet.signalFrom(at.lon, at.lat, 50);
    if (at.chip && at.chip !== current) document.getElementById(at.chip).scrollIntoView();
  });
  canvas.addEventListener("pointercancel", () => { planet.release(); canvas.style.cursor = ""; });
  canvas.addEventListener("keydown", (e) => {
    const turns = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, 8], ArrowDown: [0, -8] };
    if (turns[e.key]) { planet.turn(...turns[e.key]); e.preventDefault(); }
    else if (e.key === "Enter") { planet.signalFrom(planet.view.lon, planet.view.lat, 50); e.preventDefault(); }
  });

  addEventListener("scroll", () => follow(false), { passive: true });
  addEventListener("resize", () => { planet.resize(); follow(true); });
  document.addEventListener("visibilitychange", () => (document.hidden ? planet.stop() : planet.start()));
  planet.resize();
  follow(true);
  planet.settle();
  if (!document.hidden) planet.start();
  window.sitePlanet = planet;
})();
