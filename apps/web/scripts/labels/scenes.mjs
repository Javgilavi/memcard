import { dice, HEIGHT, WIDTH } from "./canvas.mjs";
import { CAR } from "./labels.mjs";

/** The three hours a scene is drawn at, so that a shelf of racing games isn't one picture over and over. */
const SKIES = [
  ["#3a8fe0", "#7cc4f5", "#d6f1ff"],
  ["#3a1f5a", "#b5446e", "#ffb45a"],
  ["#080c22", "#1a2350", "#4a55a0"],
];
export const HOURS = SKIES.length;

/** Sun, sunset or moon, and what goes with it. */
function sky(c, hour, seed, to = 62) {
  c.sky(SKIES[hour], 0, to);
  if (hour === 0) {
    c.cloud(8, 14, 15, "#ffffff", "#e3f0fa");
    c.cloud(54, 24, 17, "#ffffff", "#e3f0fa");
  }
  if (hour === 1) c.disc(58, to - 14, 11, "#ffe9a8");
  if (hour === 2) {
    c.stars(42, seed, to - 12);
    c.disc(60, 17, 7, "#fdf3cf");
    c.disc(57, 15, 6, "#1a2350");
  }
}

const GRASS = [
  ["#8fd070", "#4fa84a", "#2f7a3c"],
  ["#b5703f", "#7a4038", "#4a2434"],
  ["#2f5a58", "#1f4048", "#122a38"],
];
const LEAF = [
  ["#6fc25a", "#3f8a44", "#6a4426"],
  ["#d8703f", "#8a3a3a", "#3a1a26"],
  ["#2f6a5a", "#1a4448", "#101c2a"],
];
const WALL = [
  ["#e6e0d0", "#b8b0a0", "#4a5a70"],
  ["#a86a6a", "#6a3a54", "#ffd070"],
  ["#4a5688", "#2f3860", "#ffd070"],
];

/** A little person in the dark: head, body, and arms and legs that reach where `to` says. */
function figure(c, x, y, color, [handA, handB, footA, footB]) {
  c.disc(x, y - 13, 2, color);
  c.rect(x - 2, y - 10, 5, 6, color);
  c.line(x - 1, y - 9, x + handA[0], y - 9 + handA[1], color, 2);
  c.line(x + 1, y - 9, x + handB[0], y - 9 + handB[1], color, 2);
  c.line(x - 1, y - 5, x + footA, y, color, 2);
  c.line(x + 1, y - 5, x + footB, y, color, 2);
}

/** Keyed by genre slug (core/genres.ts). `other` is for the rest, and for games without one. */
export const SCENES = {
  adventure(c, hour) {
    sky(c, hour, 3);
    const [far, near, deep] = GRASS[hour];
    c.peak(
      28,
      20,
      66,
      34,
      ["#8a9ab8", "#7a4a68", "#39447a"][hour],
      ["#66789a", "#54304f", "#262f5a"][hour],
      [["#ffffff", "#ffd8c0", "#aab4e0"][hour], ["#d0dcec", "#d8988a", "#7a86c0"][hour]],
    );
    c.hills(58, 6, far, 4, 16);
    c.hills(68, 5, near, 9, 13);
    for (const [x, h] of [
      [70, 26],
      [62, 20],
      [77, 19],
    ])
      c.pine(x, 70, h, LEAF[hour][0], LEAF[hour][1]);
    c.roof(12, 53, 22, 13, "#f0a04a", "#b8642a");
    c.roof(19, 58, 7, 8, "#3a2018", "#2a1610");
    c.disc(42, 66, 2, "#ffd84a");
    c.dot(42, 63, "#fff1b0");
    c.hills(84, 3, deep, 21, 9);
    c.tufts(80, 60, [far, deep], 5, 6);
  },
  "role-playing-rpg"(c, hour) {
    sky(c, hour, 8);
    const [far, near, deep] = GRASS[hour];
    const [wall, shade, light] = WALL[hour];
    const [tile, dark] = [
      ["#3f6fb0", "#28497a"],
      ["#5a2a5a", "#3a1840"],
      ["#232b5a", "#161c40"],
    ][hour];
    c.hills(60, 5, far, 14, 15);
    for (const [x, w, h] of [
      [20, 9, 30],
      [50, 9, 34],
      [31, 18, 40],
    ]) {
      c.tower(x, 66, w, h, wall, shade, light);
      c.roof(x - 2, 66 - h - 13, w + 4, 13, tile, dark);
    }
    c.rect(36, 56, 8, 10, "#3a2a24");
    c.disc(40, 56, 4, "#3a2a24");
    c.rect(39, 6, 1, 8, dark);
    c.rect(40, 6, 6, 3, "#e0483c");
    c.hills(70, 4, near, 5, 12);
    c.hills(86, 3, deep, 11, 10);
    c.tree(8, 72, 7, ...LEAF[hour]);
    c.tree(73, 74, 8, ...LEAF[hour]);
  },
  shooter(c, hour) {
    sky(c, hour, 5, 58);
    const tones = [
      ["#9ab8c8", "#6a8a9c", "#3a5262"],
      ["#a8506a", "#6a2f54", "#321a38"],
      ["#2f3a6a", "#1c2446", "#0c1024"],
    ][hour];
    c.skyline(60, [14, 32], tones[0], 4, null, [7, 13]);
    c.skyline(66, [8, 20], tones[1], 9, hour ? "#ffd070" : null, [7, 12]);
    c.rect(0, 64, WIDTH, HEIGHT - 64, tones[2]);
    c.speckle(66, HEIGHT, 50, [tones[1]], 7);
    for (const x of [6, 60]) {
      c.rect(x, 58, 14, 8, "#5a5a44");
      c.rect(x, 61, 14, 1, "#3a3a2c");
      c.rect(x + 6, 58, 1, 8, "#3a3a2c");
    }
    const red = "#ff4a3a";
    for (let a = 0; a < 6.3; a += 0.02)
      if (Math.abs(Math.sin(a * 2)) > 0.25)
        c.rect(40 + Math.cos(a) * 15, 36 + Math.sin(a) * 15, 2, 2, red);
    for (const [x, y, w, h] of [
      [20, 36, 10, 2],
      [51, 36, 10, 2],
      [40, 16, 2, 10],
      [40, 47, 2, 10],
    ])
      c.rect(x, y, w, h, red);
    c.rect(40, 36, 2, 2, red);
  },
  platform(c, hour) {
    sky(c, hour, 11, 70);
    const [far, near] = GRASS[hour];
    c.hills(66, 9, near, 6, 11);
    const [grass, rock, dark] = [far, "#a8683a", "#74441f"];
    c.floating(4, 58, 24, grass, rock, dark);
    c.floating(33, 42, 18, grass, rock, dark);
    c.floating(56, 28, 22, grass, rock, dark);
    for (const [x, y] of [
      [36, 32],
      [42, 30],
      [48, 32],
      [12, 46],
      [20, 46],
    ]) {
      c.disc(x, y, 2, "#e0901a", 3);
      c.disc(x, y, 1, "#ffe04a", 2);
    }
    c.rect(68, 8, 1, 19, "#f4efe6");
    c.rect(69, 8, 8, 5, "#ff4f5e");
    c.rect(8, 49, 9, 8, "#9a5ae0");
    c.rect(9, 48, 7, 1, "#b88aff");
    c.rect(14, 49, 3, 8, "#6a34a8");
    for (const x of [10, 13]) c.rect(x, 51, 2, 3, "#ffffff");
    for (const x of [11, 14]) c.rect(x, 52, 1, 2, "#1a1030");
  },
  strategy(c, hour) {
    const water = [
      ["#4ab0d8", "#2f8ac0"],
      ["#8a4a6e", "#5a2f5e"],
      ["#1f3a6a", "#142850"],
    ][hour];
    c.sky(water, 0, HEIGHT);
    c.speckle(0, HEIGHT, 60, [["#8fd8f0"], ["#c87a8a"], ["#3a5a94"]][hour], 4);
    const land = (cx, cy, rx, ry, seed) => {
      const roll = dice(seed);
      const waves = [2, 3, 5].map((f) => [f, roll() * 6, 0.12 + roll() * 0.08]);
      for (let y = -ry * 2; y < ry * 2; y++)
        for (let x = -rx * 2; x < rx * 2; x++) {
          const a = Math.atan2(y / ry, x / rx);
          const reach = 1 + waves.reduce((sum, [f, p, k]) => sum + Math.sin(a * f + p) * k, 0);
          const at = Math.hypot(x / rx, y / ry) / reach;
          if (at < 1)
            c.dot(
              cx + x,
              cy + y,
              at > 0.86 ? ["#f0dca0", "#e0a070", "#6a7298"][hour] : GRASS[hour][at > 0.5 ? 1 : 0],
            );
        }
    };
    land(26, 26, 20, 16, 3);
    land(60, 48, 17, 15, 8);
    land(18, 78, 16, 14, 5);
    for (let s = 0; s <= 16; s++)
      if (s % 2) c.rect(28 + s * 1.9, 30 + Math.sin(s / 5) * 6 + s * 0.8, 2, 1, "#fff1d0");
    const [wall, shade, light] = WALL[hour];
    c.tower(20, 26, 8, 12, wall, shade, light);
    c.tower(56, 50, 8, 12, wall, shade, light);
    c.rect(23, 4, 1, 8, "#2a2018");
    c.rect(24, 4, 7, 5, "#3a7af0");
    c.rect(59, 28, 1, 8, "#2a2018");
    c.rect(60, 28, 7, 5, "#f04a3a");
    for (const [x, y] of [
      [36, 20],
      [12, 34],
      [70, 56],
      [50, 58],
    ])
      c.tree(x, y, 3, ...LEAF[hour]);
  },
  tactical(c, hour) {
    c.sky(
      [
        ["#c9b48a", "#a88a5a"],
        ["#6a3a4a", "#3a2034"],
        ["#1c2444", "#0f1428"],
      ][hour],
      0,
      HEIGHT,
    );
    const [light, dark, side] = [
      ["#f0e2bc", "#6a8a4a", "#4a3a20"],
      ["#ffc890", "#a04a4a", "#2a1420"],
      ["#7a88c0", "#2f3a6e", "#0a0e1e"],
    ][hour];
    const at = (u, v) => [40 + (u - v) * 6.4, 8 + (u + v) * 4];
    for (let y = 0; y < 76; y++)
      for (let x = 0; x < WIDTH; x++) {
        const a = (x - 40) / 6.4;
        const b = (y - 8) / 4;
        const [u, v] = [(a + b) / 2, (b - a) / 2];
        if (u >= 0 && v >= 0 && u < 6 && v < 6)
          c.dot(x, y, (Math.floor(u) + Math.floor(v)) % 2 ? dark : light);
      }
    for (let x = 2; x < 78; x++)
      c.rect(x, 32 + Math.round((1 - Math.abs(x - 40) / 38.4) * 24), 1, 5, side);
    for (const [u, v, bright, deep] of [
      [1.5, 1.5, "#4a90ff", "#2050b0"],
      [0.5, 3.5, "#4a90ff", "#2050b0"],
      [4.5, 2.5, "#ff5a4a", "#a82424"],
      [3.5, 4.5, "#ff5a4a", "#a82424"],
      [5.5, 4.5, "#ff5a4a", "#a82424"],
    ]) {
      const [x, y] = at(u, v).map(Math.round);
      c.disc(x, y, 4, deep, 2);
      c.rect(x - 2, y - 7, 5, 7, bright);
      c.rect(x + 1, y - 7, 2, 7, deep);
      c.disc(x, y - 9, 3, bright);
    }
  },
  simulator(c, hour) {
    sky(c, hour, 6, 50);
    const [far, near, deep] = GRASS[hour];
    c.hills(48, 5, far, 3, 17);
    c.tower(62, 52, 7, 20, ...WALL[hour]);
    c.roof(60, 26, 11, 6, "#c05a3a", "#8a3a24");
    for (const [dx, dy] of [
      [-9, -6],
      [6, -9],
      [9, 6],
      [-6, 9],
    ])
      c.line(65, 34, 65 + dx, 34 + dy, "#f4efe6", 2);
    c.rect(12, 38, 22, 15, "#d0402f");
    c.rect(28, 38, 6, 15, "#9a2a20");
    c.roof(9, 28, 28, 11, "#8a4a34", "#5f3024");
    c.rect(18, 44, 8, 9, "#f4efe6");
    c.line(18, 44, 25, 52, "#9a2a20");
    c.line(25, 44, 18, 52, "#9a2a20");
    c.rect(0, 53, WIDTH, HEIGHT - 53, deep);
    for (let y = 53; y < HEIGHT; y++)
      for (let x = 0; x < WIDTH; x++) {
        const row = (x - 40) / (4 + (y - 50) * 0.32);
        if (Math.floor(row) % 2 === 0) c.dot(x, y, near);
        else if ((y * 3 + Math.floor(row) * 5) % 7 === 0) c.dot(x, y, "#ffd84a");
      }
  },
  puzzle(c, hour) {
    c.sky(
      [
        ["#2f3f8a", "#5a4ab0"],
        ["#5a2050", "#b04a5a"],
        ["#0c1a30", "#1a3a50"],
      ][hour],
      0,
      HEIGHT,
    );
    const colors = [
      ["#ff5a6a", "#b82a44"],
      ["#ffd84a", "#c98a1a"],
      ["#4ad88a", "#1f9058"],
      ["#4ab8ff", "#1f6ac0"],
      ["#c07aff", "#7a3ac8"],
    ];
    const roll = dice(17 + hour);
    c.rect(5, 5, 71, 99, ["#1a2458", "#38102f", "#081020"][hour]);
    for (let j = 0; j < 7; j++)
      for (let i = 0; i < 5; i++) {
        const [x, y] = [7 + i * 14, 7 + j * 14];
        const kind = Math.floor(roll() * 5);
        const [bright, dark] = colors[kind];
        c.rect(x, y, 11, 11, ["#28336e", "#4a1a40", "#10203a"][hour]);
        if (kind === 0) c.disc(x + 5, y + 5, 4, bright);
        if (kind === 1)
          c.sprite(
            ["...#...", "..###..", ".#####.", "#######", ".#####.", "..###..", "...#..."],
            x + 2,
            y + 2,
            { "#": bright },
          );
        if (kind === 2) c.rect(x + 2, y + 2, 8, 8, bright);
        if (kind === 3)
          c.sprite(
            ["...#...", "...#...", "..###..", "..###..", ".#####.", ".#####.", "#######"],
            x + 2,
            y + 2,
            { "#": bright },
          );
        if (kind === 4)
          c.sprite(
            [".#...#.", "###.###", "#######", "#######", ".#####.", "..###..", "...#..."],
            x + 2,
            y + 2,
            { "#": bright },
          );
        c.rect(x + 3, y + 9, 6, 1, dark);
        c.rect(x + 4, y + 3, 2, 1, "#ffffff");
      }
  },
  "hack-and-slash-beat-em-up"(c, hour) {
    c.sky(
      [
        ["#5a1a24", "#c0402f", "#ffb04a"],
        ["#2a0f2e", "#8a2440", "#ff7a3a"],
        ["#0a0c1c", "#2a1a3a", "#7a2438"],
      ][hour],
      0,
      66,
    );
    c.peak(14, 40, 72, 26, "#4a2028", "#2f121c", null);
    c.peak(68, 34, 72, 30, "#4a2028", "#2f121c", null);
    c.hills(66, 4, "#2a0f18", 5, 9);
    const roll = dice(6 + hour);
    for (let n = 0; n < 40; n++) c.dot(roll() * WIDTH, roll() * 64, ["#ffd070", "#ff8a3a"][n % 2]);
    c.rect(38, 24, 5, 38, "#e6eef4");
    c.rect(41, 24, 2, 38, "#93a6b4");
    c.rect(31, 21, 19, 3, "#ffd84a");
    c.rect(31, 23, 19, 1, "#b8822a");
    c.rect(39, 12, 3, 9, "#7a3a2a");
    c.disc(40, 10, 2, "#ffd84a");
    c.hills(62, 2, "#1c0a12", 9, 8);
    c.line(20, 22, 32, 40, "#ffffff", 1);
    c.line(60, 18, 50, 38, "#ffffff", 1);
    c.disc(40, 60, 13, "#1c0a12", 5);
    c.tufts(70, 40, ["#4a2028", "#3a1620"], 8, 7);
  },
  "card-and-board-game"(c, hour) {
    c.sky(
      [
        ["#2f8a5a", "#1f6a44"],
        ["#8a3a3a", "#5a2028"],
        ["#23386e", "#141f44"],
      ][hour],
      0,
      HEIGHT,
    );
    c.speckle(0, HEIGHT, 80, [["#267a4e"], ["#74302f"], ["#1c2c58"]][hour], 3);
    const card = (cx, cy, tilt, suit, color) => {
      const [cos, sin] = [Math.cos(tilt), Math.sin(tilt)];
      for (let y = -24; y <= 24; y++)
        for (let x = -24; x <= 24; x++) {
          const [u, v] = [x * cos + y * sin, -x * sin + y * cos];
          if (Math.abs(u) > 13 || Math.abs(v) > 18) continue;
          const edge = Math.abs(u) > 12 || Math.abs(v) > 17;
          c.dot(cx + x, cy + y, edge ? "#3a3040" : "#fffaf0");
        }
      c.sprite(suit, cx - 7, cy - 7, { "#": color }, 2);
    };
    card(
      22,
      38,
      -0.32,
      ["...#...", "..###..", ".#####.", "#######", ".#.#.#.", "...#...", "..###.."],
      "#26202e",
    );
    card(
      58,
      38,
      0.32,
      ["...#...", "..###..", ".#####.", "#######", ".#####.", "..###..", "...#..."],
      "#e0352c",
    );
    card(
      40,
      33,
      0,
      [".##.##.", "#######", "#######", "#######", ".#####.", "..###..", "...#..."],
      "#e0352c",
    );
    c.disc(12, 68, 6, "#c98a1a", 3);
    c.disc(12, 66, 6, "#ffd84a", 3);
    c.disc(66, 68, 6, "#8a2424", 3);
    c.disc(66, 66, 6, "#ff5a4a", 3);
  },
  fighting(c, hour) {
    c.sky(
      [
        ["#ffb04a", "#ff7a3a", "#c03a2a"],
        ["#1a1440", "#5a2470", "#d04a6a"],
        ["#0a1020", "#143a4a", "#2f8a8a"],
      ][hour],
      0,
      58,
    );
    c.disc(40, 32, 19, ["#ffe9a8", "#ffb06a", "#b8f0e0"][hour]);
    for (const x of [6, 68]) {
      c.rect(x + 2, 0, 1, 10, "#1a1018");
      c.disc(x + 2, 15, 5, "#e0352c", 6);
      c.rect(x - 1, 14, 7, 1, "#8a1a1a");
      c.rect(x, 9, 5, 1, "#1a1018");
      c.rect(x, 21, 5, 1, "#1a1018");
    }
    figure(c, 26, 57, "#160d18", [[9, -2], [6, 3], -4, 5]);
    figure(c, 53, 57, "#160d18", [[-12, -5], [5, 2], -7, 4]);
    c.sprite(["..#..", "#.#.#", ".###.", "#####", ".###.", "#.#.#", "..#.."], 36, 41, {
      "#": "#ffffff",
    });
    c.rect(0, 58, WIDTH, HEIGHT - 58, "#5a2a20");
    for (let y = 58; y < HEIGHT; y += 7) c.rect(0, y, WIDTH, 1, "#3a1a16");
    c.rect(0, 58, WIDTH, 2, "#8a4a30");
  },
  racing(c, hour) {
    sky(c, hour, 7, 40);
    const [far, near] = GRASS[hour];
    c.hills(36, 5, far, 12, 14);
    c.rect(0, 40, WIDTH, HEIGHT - 40, near);
    c.road(40, 40, [5, 116], ["#5a5a64", "#4a3440", "#262c48"][hour], {
      edge: ["#e0352c", "#ffffff"],
      stripe: "#ffe04a",
      bend: 5,
    });
    for (const [x, y] of [
      [8, 46],
      [71, 44],
    ])
      c.tree(x, y, 5, ...LEAF[hour]);
    c.sprite(
      CAR,
      42,
      55,
      [
        { r: "#e0352c", w: "#c9ecff", k: "#1a1a24", g: "#8a93a0", y: "#ffd84a" },
        { r: "#2f6ae0", w: "#ffe0b0", k: "#1a1a24", g: "#8a93a0", y: "#ffd84a" },
        { r: "#f0a01a", w: "#8ab8e0", k: "#0a0a14", g: "#8a93a0", y: "#fff1a0" },
      ][hour],
    );
  },
  arcade(c, hour) {
    c.sky(
      [
        ["#3a1a6a", "#7a2a8a"],
        ["#6a1a4a", "#c0405a"],
        ["#0a1238", "#1f2f7a"],
      ][hour],
      0,
      66,
    );
    c.rect(0, 64, WIDTH, HEIGHT - 64, "#120a24");
    for (let x = -40; x < 120; x += 10)
      c.line(40 + (x - 40) * 0.5, 64, x, HEIGHT, ["#ff5ac8", "#ffb04a", "#4ad8ff"][hour]);
    for (const y of [64, 67, 72, 80, 92])
      c.rect(0, y, WIDTH, 1, ["#ff5ac8", "#ffb04a", "#4ad8ff"][hour]);
    const cabinet = (x, main, dark, screen) => {
      c.rect(x, 12, 22, 60, dark);
      c.rect(x + 2, 10, 20, 60, main);
      c.rect(x + 4, 12, 16, 7, "#fff1a0");
      c.rect(x + 6, 15, 12, 1, dark);
      c.rect(x + 4, 22, 16, 17, "#0a0a14");
      const roll = dice(x);
      for (let j = 0; j < 3; j++)
        for (let i = 0; i < 4; i++)
          if (roll() > 0.25) c.rect(x + 6 + i * 4 - (j % 2), 24 + j * 4, 2, 2, screen);
      c.rect(x + 11, 36, 3, 2, "#ffffff");
      c.rect(x + 3, 42, 18, 6, dark);
      c.rect(x + 7, 40, 1, 4, "#c9d0d8");
      c.disc(x + 7, 39, 1, "#ff4a3a");
      c.rect(x + 13, 44, 2, 2, "#ffd84a");
      c.rect(x + 17, 44, 2, 2, "#4ad8ff");
      c.rect(x + 8, 56, 8, 8, dark);
    };
    cabinet(4, "#3a6ae0", "#1f3a8a", "#4ae08a");
    cabinet(29, "#e0483c", "#8a1f24", "#ffd84a");
    cabinet(54, "#2fa86a", "#186040", "#ff7ac8");
  },
  music(c, hour) {
    c.sky(
      [
        ["#1a1030", "#4a1f6a", "#a83a8a"],
        ["#200c1c", "#6a1a3a", "#e05a3a"],
        ["#081028", "#12386a", "#1f8a9a"],
      ][hour],
      0,
      70,
    );
    const beams = ["#ffe04a", "#ff5ac8", "#4ad8ff"];
    [
      [12, 26],
      [40, 40],
      [68, 54],
    ].forEach(([from, to], n) => {
      for (let y = 0; y < 66; y++) {
        const x = from + ((to - from) * y) / 66;
        for (let i = -y / 7 - 1; i < y / 7 + 1; i++)
          if ((Math.round(x + i) + y) % 3 === 0) c.dot(x + i, y, beams[n]);
      }
    });
    const roll = dice(13 + hour);
    for (let i = 0; i < 11; i++) {
      const h = Math.round(10 + Math.sin(i / 1.9) * 9 + roll() * 20);
      for (let s = 0; s < h; s += 3)
        c.rect(3 + i * 7, 66 - s, 5, 2, s > 24 ? "#ff4a5a" : s > 14 ? "#ffd84a" : "#4ae08a");
    }
    c.rect(0, 68, WIDTH, HEIGHT - 68, "#0c0814");
    const note = "#fffaf0";
    c.disc(33, 38, 4, note, 3);
    c.disc(48, 34, 4, note, 3);
    c.rect(36, 16, 2, 22, note);
    c.rect(51, 12, 2, 22, note);
    c.line(36, 16, 51, 12, note, 4);
  },
  indie(c, hour) {
    sky(c, hour, 19, 64);
    const [far, near, deep] = GRASS[hour];
    c.hills(62, 8, far, 8, 20);
    c.hills(70, 4, near, 3, 16);
    c.rect(28, 42, 20, 22, "#fff1da");
    c.rect(42, 42, 6, 22, "#d8c0a0");
    c.roof(24, 28, 28, 15, "#e9767a", "#b04a54");
    c.rect(42, 28, 4, 8, "#8a5a4a");
    for (const [x, y, r] of [
      [45, 23, 2],
      [48, 18, 2],
      [50, 12, 3],
    ])
      c.disc(x, y, r, ["#ffffff", "#ffd8c0", "#8a94c8"][hour]);
    c.rect(32, 54, 6, 10, "#7a4a34");
    c.rect(42, 48, 5, 5, hour ? "#ffd84a" : "#8ad0f0");
    c.rect(31, 46, 5, 5, hour ? "#ffd84a" : "#8ad0f0");
    c.tree(66, 66, 9, ...LEAF[hour]);
    c.rect(8, 50, 1, 16, "#3a3040");
    c.disc(8, 48, 2, "#ffe9a0");
    c.rect(33, 64, 5, HEIGHT - 64, "#f0dcb0");
    c.tufts(80, 40, [far, deep], 6, 5);
    c.speckle(72, HEIGHT, 26, ["#ffffff", "#ffb0c0"], 12);
  },
  sport(c, hour) {
    sky(c, hour, 2, 34);
    c.rect(0, 26, WIDTH, 12, ["#5a6a8a", "#4a2a44", "#1c2444"][hour]);
    c.speckle(27, 37, 170, ["#ffd8b0", "#e0483c", "#ffffff", "#ffd84a", "#4a90e0"], 9);
    for (const x of [8, 70]) {
      c.rect(x, 6, 2, 22, "#8a93a0");
      c.rect(x - 4, 3, 10, 5, "#fff9d8");
      c.rect(x - 4, 5, 10, 1, "#c9c08a");
    }
    const [stripe, turf] = [
      ["#58b858", "#479f4a"],
      ["#6a8a3a", "#56742f"],
      ["#2f7a54", "#246444"],
    ][hour];
    for (let y = 38; y < HEIGHT; y++)
      c.rect(0, y, WIDTH, 1, Math.floor(16 / (0.35 + (y - 38) / 30)) % 2 ? stripe : turf);
    c.rect(16, 44, 48, 1, "#ffffff");
    for (let x = 23; x < 57; x += 3) c.rect(x, 24, 1, 19, "#d0dce4");
    for (let y = 26; y < 43; y += 3) c.rect(22, y, 36, 1, "#d0dce4");
    c.rect(21, 22, 38, 2, "#ffffff");
    c.rect(21, 22, 2, 22, "#ffffff");
    c.rect(57, 22, 2, 22, "#ffffff");
    c.disc(40, 58, 8, "#c9d0d8");
    c.disc(39, 57, 7, "#ffffff");
    c.disc(39, 57, 2, "#26262e");
    for (const [x, y] of [
      [33, 54],
      [45, 54],
      [35, 63],
      [44, 63],
      [39, 50],
    ])
      c.rect(x, y, 2, 2, "#26262e");
    c.disc(41, 67, 7, turf, 1);
  },
  "visual-novel"(c, hour) {
    sky(c, hour, 23, 56);
    c.hills(52, 4, GRASS[hour][0], 6, 16);
    c.rect(0, 56, WIDTH, HEIGHT - 56, GRASS[hour][1]);
    for (let y = 54; y < HEIGHT; y++)
      c.rect(36 - (y - 54) * 0.5, y, 8 + (y - 54), 1, ["#f0e2c8", "#d89a80", "#5a6494"][hour]);
    const [petal, deep] = [
      ["#ffc0d8", "#f08ab0"],
      ["#ff9a9a", "#c05a78"],
      ["#a884c8", "#6a4a94"],
    ][hour];
    for (const [x, base, lean] of [
      [8, 64, 5],
      [72, 64, -5],
    ]) {
      c.line(x, base, x + lean, 34, "#5a3630", 4);
      for (const [dx, dy, r] of [
        [0, -4, 12],
        [lean * 2.2, -8, 10],
        [-lean, -14, 10],
        [lean, 3, 7],
      ])
        c.disc(x + lean + dx, 30 + dy, r, deep);
      for (const [dx, dy, r] of [
        [-1, -6, 10],
        [lean * 2.2, -10, 7],
        [-lean, -16, 7],
      ])
        c.disc(x + lean + dx, 30 + dy, r, petal);
    }
    const roll = dice(4);
    for (let n = 0; n < 44; n++) c.rect(roll() * WIDTH, 24 + roll() * 60, 2, 1, petal);
    figure(c, 40, 64, ["#3a3a5a", "#2a1430", "#0c1024"][hour], [[-3, 6], [4, 6], -1, 1]);
  },
  "point-and-click"(c, hour) {
    const [wall, dark, floor] = [
      ["#c9a870", "#a8864f", "#6a4a2c"],
      ["#8a4a4a", "#6a3038", "#3a1a20"],
      ["#3a4a6e", "#2a3654", "#181f36"],
    ][hour];
    // The view first, then the room around the window.
    c.sky(SKIES[hour], 8, 34);
    if (hour === 2) c.disc(52, 15, 3, "#fdf3cf");
    for (let x = 0; x < WIDTH; x++) {
      const paper = x % 8 < 4 ? dark : wall;
      if (x < 40 || x > 57) c.rect(x, 0, 1, 58, paper);
      else {
        c.rect(x, 0, 1, 10, paper);
        c.rect(x, 30, 1, 28, paper);
      }
    }
    for (const [x, y, w, h] of [
      [38, 8, 22, 2],
      [38, 30, 22, 2],
      [38, 8, 2, 24],
      [58, 8, 2, 24],
      [48, 10, 2, 20],
    ])
      c.rect(x, y, w, h, "#4a2a18");
    c.rect(0, 58, WIDTH, HEIGHT - 58, floor);
    c.rect(0, 56, WIDTH, 2, "#2a1a14");
    c.rect(8, 16, 20, 40, "#4a2a18");
    c.rect(10, 18, 16, 38, "#7a4a2a");
    for (const y of [21, 38]) c.rect(12, y, 12, 13, "#5f3820");
    c.disc(23, 38, 1, "#ffd84a");
    c.rect(38, 46, 34, 3, "#5a3420");
    c.rect(40, 49, 3, 14, "#3a2014");
    c.rect(67, 49, 3, 14, "#3a2014");
    c.rect(62, 36, 1, 10, "#2a2018");
    c.roof(57, 30, 12, 7, "#ffe08a", "#e0b04a");
    c.rect(43, 43, 9, 3, "#f4efe6");
    c.rect(44, 42, 7, 1, "#c9c0b0");
    c.sprite(
      [
        "#.......",
        "##......",
        "#w#.....",
        "#ww#....",
        "#www#...",
        "#wwww#..",
        "#wwwww#.",
        "#ww####.",
        "##w#....",
        "#.#w#...",
        "...##...",
      ],
      46,
      50,
      { "#": "#101018", w: "#ffffff" },
      1.6,
    );
  },
  moba(c, hour) {
    const [far, near, deep] = [
      ["#5fae5a", "#3f8a48", "#2a6238"],
      ["#a8643f", "#7a4034", "#4a2430"],
      ["#2f6a64", "#1f4a50", "#122c38"],
    ][hour];
    c.rect(0, 0, WIDTH, HEIGHT, near);
    const roll = dice(31);
    for (let n = 0; n < 46; n++)
      c.disc(roll() * WIDTH, roll() * HEIGHT, 3 + roll() * 3, roll() > 0.5 ? deep : far);
    for (let s = -10; s < 130; s++)
      c.rect(
        -10 + s + Math.sin(s / 9) * 3,
        6 + s * 0.6,
        9,
        9,
        ["#3aa0d0", "#7a4a8a", "#2a4a94"][hour],
      );
    for (let s = 0; s < 110; s++)
      c.rect(s * 0.9 - 6, 70 - s * 0.5, 10, 9, ["#e0c48a", "#e0a070", "#6a78a8"][hour]);
    for (const [x, y, bright, dark] of [
      [14, 58, "#4ab8ff", "#1f5ab0"],
      [62, 32, "#ff5a4a", "#a82424"],
    ]) {
      c.disc(x, y, 10, dark, 6);
      c.disc(x, y - 1, 8, "#c9d0d8", 5);
      c.tower(x - 4, y - 1, 9, 17, "#e6e9ee", "#a8b0bc", null);
      c.disc(x, y - 23, 4, bright);
      c.disc(x - 1, y - 24, 1, "#ffffff");
    }
    for (const [x, y, k] of [
      [29, 50, "#1f5ab0"],
      [27, 57, "#1f5ab0"],
      [34, 54, "#1f5ab0"],
      [48, 45, "#a82424"],
      [51, 38, "#a82424"],
      [44, 39, "#a82424"],
    ]) {
      c.rect(x, y, 3, 4, k);
      c.rect(x, y - 2, 3, 2, "#ffe0c0");
    }
  },
  other(c, hour) {
    const [wall, line, wood] = [
      ["#e0b088", "#d09c72", "#8a5230"],
      ["#7a3a54", "#6a2f48", "#4a2028"],
      ["#26305c", "#1f284e", "#3a2434"],
    ][hour];
    c.rect(0, 0, WIDTH, HEIGHT, wall);
    for (let y = 0; y < 60; y += 10)
      for (let x = (y / 10) % 2 ? 2 : 7; x < WIDTH; x += 10) c.rect(x, y + 4, 2, 2, line);
    c.rect(0, 60, WIDTH, HEIGHT - 60, wood);
    c.rect(0, 60, WIDTH, 2, "#c07a48");
    c.line(34, 14, 24, 2, "#2a2430");
    c.line(46, 14, 56, 2, "#2a2430");
    c.rect(14, 14, 52, 42, "#3a3440");
    c.rect(16, 16, 48, 38, "#54505e");
    c.rect(20, 19, 32, 31, "#101018");
    for (let y = 20; y < 49; y++)
      for (let x = 21; x < 51; x++) {
        const ground = 42 + Math.round(Math.sin(x / 5) * 2);
        c.dot(
          x,
          y,
          y > ground
            ? GRASS[hour][0]
            : SKIES[(hour + 1) % 3][Math.min(Math.floor((y - 20) / 8), 2)],
        );
      }
    c.sprite(["..#..", ".###.", "#####", ".###.", ".#.#."], 33, 32, { "#": "#ffe04a" }, 1);
    for (const y of [22, 30]) c.disc(58, y, 2, "#c9c0b0");
    for (let y = 38; y < 50; y += 2) c.rect(55, y, 7, 1, "#3a3440");
    c.rect(20, 56, 4, 4, "#2a2430");
    c.rect(56, 56, 4, 4, "#2a2430");
    c.rect(24, 64, 32, 9, "#d8d4e0");
    c.rect(24, 70, 32, 3, "#a8a2b8");
    c.rect(34, 62, 12, 4, "#5a5468");
    c.dot(28, 67, "#ff4a3a");
    c.line(24, 70, 10, 80, "#1a1620");
  },
};
