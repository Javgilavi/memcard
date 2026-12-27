// What's drawn on each label. The pictures are our own: a place, a mood, a thing the game is about.
// Never its characters, its logo or its box, which aren't ours to draw.
import { dice, HEIGHT, WIDTH } from "./canvas.mjs";

const BOAT = [
  ".......m........",
  ".......mw.......",
  ".......mwww.....",
  ".......mwwwww...",
  "......wmwwwwww..",
  ".....wwmwwwwwww.",
  "....www mwwwwww.",
  "...wwww mwwwww..",
  ".......mm.......",
  "rrrrrrrmmrrrrrrr",
  ".rrrrrrrrrrrrrr.",
  "..rrrrrrrrrrrr..",
];
export const CAR = [
  "......kkkkkkk......",
  "....kkggggkggkk....",
  "...kkgggggkgggkk...",
  ".rrrrrrrrrrrrrrrrr.",
  "rrrrrrrrrrrrrrrrrry",
  "rrkkkrrrrrrrrkkkrrr",
  ".kkwkkrrrrrrkkwkkr.",
  "..kkk........kkk...",
];
const SWORD = [
  "...w...",
  "..wwg..",
  "..wwg..",
  "..wwg..",
  "..wwg..",
  "..wwg..",
  "..wwg..",
  "..wwg..",
  "..wwg..",
  "..wwg..",
  "..wwg..",
  "..wwg..",
  "..wwg..",
  "hhhhhhh",
  "h..b..h",
  "...b...",
  "...b...",
  "..hhh..",
];
const WOLF = [
  "..................d...",
  ".................dd...",
  "...............dddd...",
  "..............ddddd...",
  ".............ddddd....",
  "...........d.dddd.....",
  ".d.........ddddddd....",
  ".dd...dddddddddddd....",
  "..ddddddddddddddd.....",
  "...dddddddddddddd.....",
  "....ddddddddddddd.....",
  "....ddddd.dddddd......",
  "....ddd....ddd.d......",
  "....dd......dd.d......",
  "...dd.......dd.d......",
  "...dd.......dd.d......",
  "...ddd......ddddd.....",
];
const WANDERER = [
  ".....sss.....",
  "...sssssss...",
  ".sssssssssss.",
  "....dddd.....",
  "....dddd.....",
  "...rrrrrr....",
  "..rrrrrrrr...",
  "..rrrrrrrrk..",
  "..rrrrrrr.kk.",
  "...rrrrrr..kk",
  "...dddddd...k",
  "...dddddd....",
  "..dddddddd...",
  "..dddddddd...",
  "..ddd..ddd...",
  "..dd....dd...",
];
const OCARINA = [
  "..........kk....",
  ".........kbbk...",
  "...kkkkkkbbk....",
  ".kkbbbbbbbbkk...",
  "kbbbllbbbbbbbkk.",
  "kbblkbbkbbkbbbbk",
  "kbbbbbbbbbbbbbk.",
  ".kbbbkbbkbbbkk..",
  "..kkbbbbbkkk....",
  "....kkkkk.......",
];
const GHOST = [
  "....wwwwww....",
  "..wwwwwwwwww..",
  ".wwwwwwwwwwww.",
  ".wwkkwwwwkkww.",
  "wwwkkwwwwkkwww",
  "wwwwwwwwwwwwww",
  "wwwwwkkkkwwwww",
  "wwwwwkppkwwwww",
  "wwwwwwkkwwwwww",
  ".wwwwwwwwwwwww",
  ".wwwwwwwwwwww.",
  "..wwwwwwwwww..",
  "...wwww.www...",
  "....ww........",
];
const BALLOON = [
  "...rrwrr...",
  "..rrwwwrr..",
  ".rrrwwwrrr.",
  "rrrwwwwwrrr",
  "rrrwwwwwrrr",
  "rrrwwwwwrrr",
  ".rrrwwwrrr.",
  "..rrwwwrr..",
  "...rrwrr...",
  "...k...k...",
  "....k.k....",
  "....bbb....",
  "....bbb....",
];
const BANANAS = [
  "....k.......",
  "...yk.......",
  "..yyy.y.....",
  ".yyyyyyy....",
  ".yyoyyoyy...",
  "yyyoyyoyyy..",
  "yyo.yyoyyy..",
  "yyo.yyo.yyy.",
  "yy..yy...yy.",
  "y...yy....y.",
  "....y.......",
];
const PIN = [
  ".ww.",
  "wwww",
  "wwww",
  ".ww.",
  ".rr.",
  ".ww.",
  "wwww",
  "wwww",
  "wwww",
  "wwww",
  ".ww.",
];
const PIN_MARKER = [
  "...rrrrr...",
  "..rrrrrrr..",
  ".rrrwwwrrr.",
  ".rrwwwwwrr.",
  ".rrwwwwwrr.",
  ".rrrwwwrrr.",
  "..rrrrrrr..",
  "...rrrrr...",
  "....rrr....",
  "....rrr....",
  ".....r.....",
];
const MUSHROOM_HOUSE = [
  "....rrrrrr....",
  "..rrwwrrrrrr..",
  ".rrrwwrrrwwrr.",
  "rrrrrrrrrwwrrr",
  "rwwrrwwrrrrrrr",
  "rrrrrwwrrrrwwr",
  "...ssssssss...",
  "...skkssbbs...",
  "...skkssbbs...",
  "...sbbsssss...",
  "...sbbsssss...",
];
const EGG = [
  "....ww....",
  "..wwwwww..",
  ".wwggwwww.",
  ".wwggwwgg.",
  "wwwwwwwggw",
  "wggwwwwwww",
  "wggwwggwww",
  "wwwwwggwww",
  ".wwwwwwww.",
  "..wwwwww..",
];
const STAR = [
  "......y......",
  ".....yyy.....",
  ".....yyy.....",
  "yyyyyyyyyyyyy",
  ".yyyyyyyyyyy.",
  "..yyyyyyyyy..",
  "...yyyyyyy...",
  "..yyyyyyyyy..",
  "..yyyy.yyyy..",
  ".yyy.....yyy.",
];

const bricks = (c, x, y, columns, rows, [face, dark, light]) => {
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < columns; i++) {
      c.rect(x + i * 8, y + j * 8, 8, 8, face);
      c.rect(x + i * 8, y + j * 8, 8, 1, light);
      c.rect(x + i * 8, y + j * 8 + 7, 8, 1, dark);
      c.rect(x + i * 8, y + j * 8 + 3, 8, 1, dark);
      c.rect(x + i * 8 + 3, y + j * 8 + 1, 1, 2, dark);
      c.rect(x + i * 8 + 7, y + j * 8 + 4, 1, 3, dark);
    }
};
const checkers = (c, x, y, w, h, size, colors) => {
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++)
      c.dot(x + i, y + j, colors[(Math.floor(i / size) + Math.floor(j / size)) % 2]);
};
const splat = (c, x, y, r, color, seed) => {
  const roll = dice(seed);
  c.disc(x, y, r, color);
  for (let n = 0; n < 11; n++) {
    const [angle, far] = [roll() * 6.3, r * (0.9 + roll() * 0.9)];
    c.line(
      x,
      y,
      x + Math.cos(angle) * far,
      y + Math.sin(angle) * far,
      color,
      Math.max(Math.round(r / 4), 1),
    );
    c.disc(
      x + Math.cos(angle) * far,
      y + Math.sin(angle) * far,
      Math.round(1 + roll() * r * 0.22),
      color,
    );
  }
};

/**
 * By the game's slug in `packages/catalogue/seed/games.json`. `title` has a line of lettering per
 * row, with how many of the label's 80 pixels it may take; `at` says where the lettering goes.
 */
export const LABELS = {
  "grand-theft-auto-vi": {
    title: [
      ["Grand Theft", 66],
      ["Auto VI", 72],
    ],
    at: "top",
    draw(c) {
      c.sky(["#2b1055", "#7a1f7d", "#e0447c", "#ff8a5c", "#ffd27a"], 0, 78);
      c.disc(42, 62, 17, "#ffe9a3");
      for (const [y, h] of [
        [60, 1],
        [65, 1],
        [69, 2],
        [74, 2],
      ])
        c.rect(20, y, 46, h, "#ff9a66");
      c.skyline(78, [8, 27], "#4a1a5e", 11, "#ffcf7a");
      c.sea(78, ["#d9527c", "#5a1f6b", "#1d0f3a"], "#ffb27a", 5);
      c.palm(9, 107, 46, "#1b0b2e", 7);
      c.palm(68, 107, 38, "#1b0b2e", -5);
    },
  },
  "the-last-of-us-part-ii": {
    title: [
      ["The Last of Us", 70],
      ["Part II", 46],
    ],
    at: "top",
    draw(c) {
      c.sky(["#2a3a3c", "#50675f", "#93a48a", "#d6d3a8"], 0, 74);
      c.disc(56, 48, 7, "#f1ecc4");
      c.skyline(76, [22, 40], "#6f8375", 8, null, [8, 14]);
      c.skyline(82, [10, 30], "#43564c", 3, "#5b7163", [9, 15]);
      c.hills(84, 6, "#2f4634", 4, 9);
      c.sea(92, ["#3b5650", "#1d2f2e"], "#6f8a7c", 3);
      c.tree(9, 90, 9, "#4f7a3f", "#335430", "#22301f");
      c.tree(71, 92, 11, "#4f7a3f", "#335430", "#22301f");
      c.tufts(107, 70, ["#4f7a3f", "#7a9a4a", "#22301f"], 9, 14);
    },
  },
  overwatch: {
    title: [["Overwatch", 74]],
    at: "bottom",
    draw(c) {
      c.sky(["#1d4f91", "#4c93cf", "#a9d8ee", "#ffe2b0"], 0, 80);
      c.cloud(6, 18, 20, "#f4fbff", "#c4e2f0");
      c.cloud(50, 10, 24, "#f4fbff", "#c4e2f0");
      c.skyline(80, [20, 46], "#8fb6d0", 21, null, [6, 10]);
      c.disc(40, 74, 24, "#e9f1f5");
      c.disc(44, 74, 20, "#c5d6e0");
      for (const x of [22, 30, 40, 50, 58]) c.line(40, 50, x, 78, "#8aa3b3");
      c.rect(38, 38, 4, 14, "#e9f1f5");
      c.rect(39, 30, 2, 8, "#fa9c1e");
      c.rect(0, 78, WIDTH, 29, "#2d3c4c");
      for (let x = 0; x < WIDTH; x += 10) c.rect(x, 78, 6, 2, "#fa9c1e");
    },
  },
  "mario-kart-8-deluxe": {
    title: [
      ["Mario Kart", 74],
      ["8 Deluxe", 60],
    ],
    at: "top",
    draw(c) {
      c.sky(["#1b6fd0", "#58b4f2", "#c9efff"], 0, 60);
      c.cloud(8, 50, 16, "#ffffff", "#cfe6f5");
      c.cloud(54, 46, 18, "#ffffff", "#cfe6f5");
      c.hills(60, 9, "#5fbf4d", 5, 12);
      c.hills(66, 5, "#2f9a45", 8, 17);
      c.road(64, 34, [5, 92], "#5b6070", {
        edge: ["#e8352c", "#ffffff"],
        stripe: "#ffe04d",
        bend: 30,
      });
      checkers(c, 9, 54, 48, 7, 3, ["#ffffff", "#20242e"]);
      c.rect(8, 53, 2, 24, "#e8352c");
      c.rect(56, 53, 2, 24, "#e8352c");
      c.sprite(
        CAR,
        24,
        90,
        { r: "#e8352c", k: "#20242e", g: "#a8e0f5", y: "#ffe04d", w: "#d8dde6" },
        1.6,
      );
    },
  },
  "mario-kart-world": {
    title: [
      ["Mario Kart", 74],
      ["World", 54],
    ],
    at: "top",
    draw(c) {
      c.sky(["#3a2a8c", "#c4508f", "#ff9a5a", "#ffe08a"], 0, 66);
      c.disc(56, 58, 8, "#fff3c0");
      c.peak(20, 40, 68, 26, "#7a5aa8", "#4c3a80", ["#fff1e0", "#d9b8d0"], 0.32);
      c.hills(68, 5, "#4a8a4a", 3, 14);
      c.hills(74, 4, "#2f6d3f", 9, 20);
      c.road(70, 50, [3, 80], "#4c4a63", {
        edge: ["#ffffff", "#e8352c"],
        stripe: "#ffe04d",
        bend: -46,
      });
      c.palm(8, 104, 26, "#1e4a33", 4);
      c.sprite(BALLOON, 63, 38, { r: "#e8352c", w: "#ffe9b0", k: "#3a2a50", b: "#7a4a2a" });
      c.sprite(
        CAR,
        30,
        88,
        { r: "#2f7fe0", k: "#20242e", g: "#ffd9a0", y: "#ffe04d", w: "#d8dde6" },
        1.4,
      );
    },
  },
  "mario-kart-wii": {
    title: [
      ["Mario Kart", 74],
      ["Wii", 32],
    ],
    at: "top",
    draw(c) {
      c.sky(["#0e1440", "#3b2a86", "#8a4fc0"], 0, 74);
      c.stars(60, 4, 70);
      c.planet(62, 50, 8, "#ffd27a", "#c9803a", "#ffe9b0");
      const band = ["#ff4d4d", "#ff9f43", "#ffe04d", "#5fd35f", "#4db8ff", "#9b6bff"];
      for (let y = 56; y < HEIGHT; y++) {
        const t = (y - 56) / 51;
        const x = 34 + Math.sin(t * 4.4) * 20 * (1 - t);
        const w = 5 + 78 * t;
        band.forEach((color, n) => {
          c.rect(x - w / 2 + (w * n) / 6, y, Math.ceil(w / 6), 1, color);
        });
        c.rect(x - w / 2 - 1, y, 1, 1, "#ffffff");
        c.rect(x + w / 2, y, 1, 1, "#ffffff");
      }
      c.sprite(
        CAR,
        25,
        89,
        { r: "#f4f6fb", k: "#20242e", g: "#6fc3ea", y: "#ffe04d", w: "#d8dde6" },
        1.6,
      );
    },
  },
  "super-smash-bros-ultimate": {
    title: [
      ["Super Smash Bros.", 74],
      ["Ultimate", 74],
    ],
    at: "bottom",
    draw(c) {
      c.sky(["#120a2a", "#3a1a5e", "#a8324f", "#ff8a3c"], 0, 74);
      c.stars(40, 8, 40);
      c.disc(40, 40, 24, "#ffb347");
      c.disc(40, 40, 18, "#ffe08a");
      c.floating(10, 46, 60, "#d8c9f0", "#5c4a86", "#36295a");
      c.rect(16, 30, 14, 2, "#d8c9f0");
      c.rect(50, 30, 14, 2, "#d8c9f0");
      c.rect(33, 16, 14, 2, "#d8c9f0");
      for (const [x, y, n] of [
        [23, 30, 1],
        [57, 30, 2],
        [40, 16, 3],
        [28, 45, 4],
        [51, 45, 5],
      ]) {
        const side = n % 2 ? 1 : -1;
        c.disc(x, y - 10, 1, "#120a2a", 1);
        c.rect(x - 1, y - 8, 3, 4, "#120a2a");
        c.line(x - 1, y - 4, x - 2 - (n % 2), y - 1, "#120a2a");
        c.line(x + 1, y - 4, x + 2, y - 1, "#120a2a");
        c.line(x, y - 7, x + side * 5, y - 8 - (n % 3), "#120a2a");
        c.line(x, y - 7, x - side * 3, y - 5, "#120a2a");
      }
      c.rect(0, 76, WIDTH, 31, "#120a2a");
    },
  },
  "super-mario-bros": {
    title: [
      ["Super", 40],
      ["Mario Bros.", 74],
    ],
    at: "top",
    draw(c) {
      c.sky(["#6b8cff", "#6b8cff"]);
      c.cloud(8, 48, 14, "#ffffff");
      c.cloud(56, 40, 16, "#ffffff");
      c.disc(16, 95, 14, "#1fa01f");
      c.disc(16, 95, 11, "#46c846");
      c.disc(62, 97, 9, "#1fa01f");
      c.disc(62, 97, 7, "#46c846");
      bricks(c, 28, 58, 3, 1, ["#c9602a", "#5a2410", "#f5b08a"]);
      c.rect(52, 58, 8, 8, "#f5a623");
      c.rect(52, 58, 8, 1, "#ffe08a");
      c.rect(52, 65, 8, 1, "#8a4a10");
      c.rect(54, 60, 2, 1, "#fff1b0");
      c.rect(54, 61, 1, 2, "#fff1b0");
      c.rect(70, 50, 1, 41, "#d8f0c0");
      c.disc(70, 49, 1, "#ffe04d");
      for (let i = 0; i < 6; i++) c.rect(64 + i, 52 + i, 6 - i, 1, "#ffffff");
      bricks(c, 0, 91, 10, 2, ["#c9602a", "#5a2410", "#f5b08a"]);
      bricks(c, 32, 83, 4, 1, ["#b85424", "#5a2410", "#f5b08a"]);
      bricks(c, 40, 75, 2, 1, ["#b85424", "#5a2410", "#f5b08a"]);
    },
  },
  "super-mario-world": {
    title: [
      ["Super Mario", 74],
      ["World", 58],
    ],
    at: "top",
    draw(c) {
      c.sky(["#38a8d8", "#9ae0f0", "#d8f8f0"], 0, 80);
      c.hills(66, 14, "#5fb890", 6, 10);
      c.hills(78, 10, "#3f9a6a", 2, 13);
      c.cloud(52, 50, 16, "#ffffff", "#c9ecf5");
      c.rect(0, 88, WIDTH, 19, "#b8783a");
      c.speckle(93, 107, 40, ["#8a5426", "#d8a05c"], 3);
      c.rect(0, 86, WIDTH, 5, "#48c030");
      for (let x = 0; x < WIDTH; x += 5) c.rect(x, 91, 3, 2, "#48c030");
      c.sprite(EGG, 14, 66, { w: "#ffffff", g: "#48c030" }, 2);
      c.floating(46, 66, 26, "#48c030", "#c98a4a", "#8a5426");
      c.sprite(MUSHROOM_HOUSE, 52, 54, {
        r: "#e8352c",
        w: "#ffffff",
        s: "#fff1cf",
        k: "#6b4a26",
        b: "#6fc3ea",
      });
    },
  },
  "super-mario-64": {
    title: [
      ["Super Mario", 74],
      ["64", 36],
    ],
    at: "top",
    draw(c) {
      c.sky(["#2f6fe0", "#7fb8ff", "#d8ecff"], 0, 80);
      c.cloud(4, 56, 15, "#ffffff", "#cfe0f5");
      c.cloud(60, 50, 15, "#ffffff", "#cfe0f5");
      c.hills(80, 6, "#4fae4a", 2, 12);
      c.tower(16, 88, 11, 26, "#f3ead8", "#cdbfa5", "#5a4a3a");
      c.tower(53, 88, 11, 26, "#f3ead8", "#cdbfa5", "#5a4a3a");
      c.roof(14, 50, 15, 11, "#d8352c", "#9a1f1f");
      c.roof(51, 50, 15, 11, "#d8352c", "#9a1f1f");
      c.tower(26, 88, 28, 20, "#fff6e6", "#ddcfb5");
      c.tower(34, 69, 12, 15, "#fff6e6", "#ddcfb5");
      c.roof(31, 41, 18, 13, "#d8352c", "#9a1f1f");
      c.disc(40, 60, 3, "#f2b0c8");
      c.rect(36, 78, 8, 10, "#7a4a26");
      c.rect(39, 78, 1, 10, "#4a2a14");
      c.rect(0, 88, WIDTH, 19, "#46a043");
      c.sea(92, ["#3f8fe0", "#1f5fb0"], "#a8d8ff", 5, 101);
      c.rect(34, 88, 12, 19, "#d8c39a");
      for (let y = 89; y < 107; y += 3) c.rect(34, y, 12, 1, "#a98f62");
      c.sprite(STAR, 34, 28 + 62, { y: "#ffd83a" });
    },
  },
  "super-mario-galaxy": {
    title: [
      ["Super Mario", 74],
      ["Galaxy", 66],
    ],
    at: "top",
    draw(c) {
      c.sky(["#070b26", "#152a66", "#3a4fa8", "#7a5ac0"]);
      c.stars(120, 7);
      c.planet(26, 72, 17, "#58b84a", "#2a7a3f", "#7fd86a");
      c.tree(26, 58, 6, "#8fe07a", "#4aa048", "#7a4a26");
      c.sprite(
        MUSHROOM_HOUSE,
        12,
        49,
        { r: "#e8352c", w: "#ffffff", s: "#fff1cf", k: "#6b4a26", b: "#6fc3ea" },
        0.9,
      );
      c.planet(65, 54, 8, "#ffb347", "#c96a2a", "#ffd98a");
      for (let a = 0; a < 6.3; a += 0.04)
        if (Math.sin(a) > -0.3) c.dot(65 + Math.cos(a) * 14, 54 + Math.sin(a) * 4, "#ffe9b0");
      c.planet(62, 91, 11, "#5fb8f0", "#2a6ab0", "#c9ecff");
      c.sprite(STAR, 38, 46, { y: "#ffe04d" });
      for (const [x, y, k] of [
        [8, 98, "#ff6b9a"],
        [42, 100, "#6bffb0"],
        [50, 74, "#ffe04d"],
        [74, 74, "#ff6b9a"],
        [6, 52, "#8ad8ff"],
      ])
        c.sprite([".k.", "kkk", ".k."], x, y, { k });
    },
  },
  "super-mario-bros-wonder": {
    title: [
      ["Super Mario Bros.", 74],
      ["Wonder", 70],
    ],
    at: "top",
    draw(c) {
      c.sky(["#5a3ac0", "#c05ad0", "#ffa0c0", "#ffe6b0"], 0, 84);
      c.hills(74, 9, "#8a5ad8", 5, 9);
      c.hills(82, 6, "#5a3ab0", 9, 15);
      const petals = (x, y, r, color, heart) => {
        c.line(x, y, x + 2, HEIGHT, "#2f9a55", 2);
        for (let a = 0; a < 6; a++)
          c.disc(
            x + Math.cos(a * 1.05) * r,
            y + Math.sin(a * 1.05) * r,
            Math.round(r * 0.55),
            color,
          );
        c.disc(x, y, Math.round(r * 0.55), heart);
      };
      petals(40, 64, 12, "#4db8ff", "#ffffff");
      petals(13, 78, 8, "#ffe04d", "#ff7a3c");
      petals(68, 80, 8, "#ff6b9a", "#ffe9b0");
      c.hills(99, 3, "#3fc06a", 3, 8);
      c.tufts(104, 40, ["#2f9a55", "#7fe08a"], 7, 7);
      for (const [x, y] of [
        [8, 50],
        [70, 48],
        [26, 48],
        [58, 60],
      ])
        c.sprite([".y.", "yyy", ".y."], x, y, { y: "#fff6c0" });
    },
  },
  "the-legend-of-zelda-ocarina-of-time": {
    title: [
      ["The Legend of Zelda", 74],
      ["Ocarina", 72],
      ["of Time", 60],
    ],
    at: "top",
    draw(c) {
      c.sky(["#10204a", "#3a5a8a", "#e0a060", "#ffe0a0"], 0, 78);
      c.stars(30, 5, 30);
      c.peak(58, 54, 82, 22, "#8a6a5a", "#5c4540", null);
      for (let a = 0; a < 6.3; a += 0.05)
        c.dot(58 + Math.cos(a) * 7, 56 + Math.sin(a) * 2, "#fff1d0");
      c.hills(79, 4, "#4a7a3a", 4, 14);
      c.hills(86, 4, "#2f5a2c", 9, 18);
      c.tufts(107, 60, ["#4a7a3a", "#1f3f22", "#7aa04a"], 3, 9);
      c.sprite(OCARINA, 10, 74, { k: "#12224a", b: "#3f7fd0", l: "#c9e8ff" }, 2);
    },
  },
  "the-legend-of-zelda-ocarina-of-time-2": {
    title: [
      ["The Legend of Zelda", 74],
      ["Ocarina", 72],
      ["of Time", 60],
    ],
    at: "top",
    draw(c) {
      c.sky(["#2f6fc0", "#8ac8f0", "#e6f6e0"], 0, 80);
      c.cloud(6, 54, 18, "#ffffff", "#d0e6f0");
      c.cloud(58, 48, 14, "#ffffff", "#d0e6f0");
      c.hills(80, 7, "#8ac06a", 6, 11);
      c.tower(32, 84, 16, 20, "#e6e0d0", "#b8b0a0", "#4a5a70");
      c.tower(26, 86, 6, 24, "#e6e0d0", "#b8b0a0", "#4a5a70");
      c.tower(48, 86, 6, 27, "#e6e0d0", "#b8b0a0", "#4a5a70");
      c.roof(24, 52, 10, 9, "#3f6fb0", "#28497a");
      c.roof(46, 49, 10, 9, "#3f6fb0", "#28497a");
      c.hills(85, 4, "#5aa04a", 2, 16);
      c.road(86, 42, [3, 30], "#d8c08a", { bend: 18 });
      c.tree(8, 98, 9, "#6fc05a", "#3a8a40", "#6b4a2a");
      c.tree(72, 100, 10, "#6fc05a", "#3a8a40", "#6b4a2a");
      c.tufts(107, 40, ["#3a8a40", "#a8d86a"], 6, 8);
    },
  },
  "the-legend-of-zelda-majora-s-mask": {
    title: [
      ["The Legend of Zelda", 74],
      ["Majora's Mask", 74],
    ],
    at: "bottom",
    draw(c) {
      c.sky(["#140a24", "#3a1f5a", "#8a3f7a", "#e08a5a"], 0, 80);
      c.stars(36, 6, 50);
      c.disc(42, 26, 24, "#8a5a44");
      c.disc(39, 23, 21, "#d8a86a");
      for (const [x, y, r] of [
        [30, 16, 4],
        [47, 26, 5],
        [34, 33, 3],
        [46, 10, 2],
        [25, 27, 2],
      ]) {
        c.disc(x, y, r, "#a8703f");
        c.disc(x + 1, y + 1, r - 1, "#b8804a");
      }
      for (const [x, y, x2, y2] of [
        [56, 40, 50, 47],
        [20, 42, 27, 48],
        [38, 48, 39, 53],
      ])
        c.line(x, y, x2, y2, "#ff7a2a", 2);
      c.tower(33, 82, 14, 20, "#4a3a5a", "#2f2440", null);
      c.roof(30, 55, 20, 7, "#3a2a4a", "#241a34");
      c.disc(39, 69, 4, "#ffe9a0");
      c.line(39, 69, 39, 66, "#2f2440");
      c.line(39, 69, 41, 70, "#2f2440");
      c.skyline(84, [4, 11], "#241a34", 5, "#ffc05a");
      c.rect(33, 78, 14, 6, "#3a2a4a");
      c.rect(0, 82, WIDTH, 25, "#140a24");
    },
  },
  "the-legend-of-zelda-the-wind-waker": {
    title: [
      ["The Legend of Zelda", 74],
      ["The Wind", 72],
      ["Waker", 58],
    ],
    at: "top",
    draw(c) {
      c.sky(["#1f8fd8", "#7fd0f0", "#e0f8f0"], 0, 76);
      c.cloud(4, 52, 16, "#ffffff", "#cdeaf5");
      c.cloud(58, 60, 15, "#ffffff", "#cdeaf5");
      c.hills(74, 5, "#58b868", 4, 7, 76);
      c.sea(76, ["#2fa8e0", "#1f78c8", "#14509a"], "#c9f0ff", 6);
      c.sprite(BOAT, 16, 58, { m: "#7a4a26", w: "#ffffff", r: "#d8452c" }, 3);
      c.rect(12, 94, 56, 2, "#c9f0ff");
      for (const [x, y] of [
        [8, 46],
        [68, 50],
        [61, 45],
      ])
        c.sprite(["w...w", ".w.w.", "..w.."], x, y, { w: "#ffffff" });
    },
  },
  "the-legend-of-zelda-twilight-princess": {
    title: [
      ["The Legend of Zelda", 74],
      ["Twilight", 72],
      ["Princess", 72],
    ],
    at: "top",
    draw(c) {
      c.sky(["#14121f", "#3a2f4a", "#a86a3a", "#ffc864"], 0, 92);
      c.disc(54, 67, 17, "#ffe6a0");
      for (const [x, y] of [
        [10, 52],
        [18, 66],
        [8, 76],
        [70, 48],
        [74, 80],
        [26, 54],
      ])
        c.rect(x, y, 2, 2, "#14121f");
      c.hills(92, 5, "#5a3a2a", 7, 13);
      for (let x = 18; x < WIDTH; x++)
        c.rect(x, 90 - Math.round(((x - 18) / 62) ** 0.6 * 9), 1, 30, "#14121f");
      c.sprite(WOLF, 30, 55, { d: "#14121f" }, 2);
      c.tufts(104, 44, ["#14121f", "#2a2030"], 4, 12);
    },
  },
  "the-legend-of-zelda-a-link-to-the-past": {
    title: [
      ["The Legend of Zelda", 74],
      ["A Link to", 72],
      ["the Past", 64],
    ],
    at: "top",
    draw(c) {
      c.sky(["#0f3a24", "#1f6a3a", "#4aa04a"]);
      for (const [x, y] of [
        [6, 66],
        [22, 58],
        [58, 58],
        [75, 66],
        [4, 88],
        [76, 88],
      ])
        c.tree(x, y + 14, 9, "#3f9a4a", "#1f5a34", "#5a3a20");
      c.disc(40, 84, 24, "#0f3a24", 17);
      c.disc(40, 82, 22, "#8ad86a", 15);
      for (const x of [31, 40, 49]) c.rect(x - 0.5, 42, 2, 40, "#e6ffc0");
      c.rect(27, 90, 26, 8, "#8a8a9a");
      c.rect(27, 90, 26, 2, "#c4c4d0");
      c.rect(31, 85, 18, 6, "#a8a8b8");
      c.rect(31, 85, 18, 1, "#dcdce6");
      c.sprite(
        [...SWORD].reverse(),
        33,
        51,
        { w: "#f4faff", g: "#9ab8d0", h: "#4a5ac0", b: "#2f3a8a" },
        2,
      );
      c.tufts(107, 40, ["#2f8a3f", "#b0f08a"], 3, 6);
    },
  },
  "poke-mon-red": {
    title: [
      ["Pokémon", 74],
      ["Red", 42],
    ],
    at: "top",
    draw(c) {
      c.sky(["#7a1010", "#d8352c", "#ff8a4a", "#ffd98a"], 0, 76);
      c.peak(40, 46, 80, 34, "#7a3a2a", "#4a2018", null);
      c.disc(40, 47, 5, "#ffe04d", 2);
      for (const [x, y, k] of [
        [40, 42, "#ff9a3c"],
        [36, 38, "#ffcf5a"],
        [45, 37, "#ff9a3c"],
        [41, 34, "#ffe9a0"],
      ])
        c.rect(x, y, 2, 2, k);
      for (let y = 50; y < 78; y++) c.rect(40 + Math.sin(y / 4) * 2, y, 2, 1, "#ff9a3c");
      c.hills(80, 4, "#5a8a3a", 6, 13);
      c.tufts(96, 150, ["#3f7a34", "#6fae4a", "#2a5a2c"], 4, 14);
      c.rect(0, 98, WIDTH, 9, "#2a5a2c");
      c.tufts(107, 70, ["#6fae4a", "#4a8a3c"], 9, 12);
      c.disc(36, 91, 9, "#16301c", 4);
      for (const x of [30, 38]) c.rect(x, 89, 4, 4, "#ffffff");
      for (const x of [32, 40]) c.rect(x, 90, 2, 3, "#1a1a1a");
    },
  },
  "poke-mon-emerald": {
    title: [
      ["Pokémon", 74],
      ["Emerald", 68],
    ],
    at: "top",
    draw(c) {
      c.sky(["#0a3a34", "#12806a", "#5fd8a0", "#d8ffd0"], 0, 74);
      c.floating(26, 64, 28, "#5fd070", "#7a8a70", "#4a5a4c");
      c.tower(36, 63, 8, 12, "#c9d8b8", "#8fa088", "#2a5a4a");
      c.roof(34, 44, 12, 8, "#f0c84a", "#b8902a");
      c.sea(82, ["#2fc0a0", "#127a80", "#0a4a5a"], "#c9ffe6", 8);
      c.palm(8, 107, 34, "#063028", 5);
      c.palm(72, 107, 28, "#063028", -5);
    },
  },
  "poke-mon-heartgold": {
    title: [
      ["Pokémon", 74],
      ["HeartGold", 72],
    ],
    at: "top",
    draw(c) {
      c.sky(["#8a3a10", "#e08a2a", "#ffd06a", "#fff1c0"], 0, 84);
      c.disc(40, 58, 15, "#fff9e0");
      c.hills(80, 8, "#c96a2a", 3, 12);
      const storey = (y, w) => {
        c.roof(40 - w / 2 - 3, y, w + 6, 4, "#4a2a3a", "#2f1a28");
        c.rect(40 - w / 2 - 4, y + 3, w + 8, 1, "#ffd06a");
        c.rect(40 - w / 2, y + 4, w, 6, "#b8352c");
        for (let x = 40 - w / 2 + 2; x < 40 + w / 2 - 1; x += 4) c.rect(x, y + 5, 2, 3, "#ffe9a0");
      };
      c.rect(39, 42, 2, 8, "#ffd06a");
      [16, 20, 24, 28].forEach((w, n) => {
        storey(48 + n * 10, w);
      });
      c.hills(92, 4, "#7a3a20", 8, 16);
      for (const [x, y] of [
        [8, 98],
        [22, 104],
        [58, 104],
        [73, 97],
      ])
        c.tree(x, y, 8, "#ff9a3c", "#c9582a", "#4a2a1a");
    },
  },
  "poke-mon-sword": {
    title: [
      ["Pokémon", 74],
      ["Sword", 58],
    ],
    at: "top",
    draw(c) {
      c.sky(["#0f4a7a", "#3f9ad0", "#c9f0f0"], 0, 78);
      c.hills(76, 7, "#5f9a5a", 3, 11);
      c.skyline(80, [6, 14], "#8a6a5a", 9, "#ffe9a0");
      c.tower(12, 80, 7, 26, "#a88a72", "#7a6250", "#ffe9a0");
      c.disc(15, 60, 2, "#fff6e0");
      c.hills(86, 5, "#3f8a4a", 5, 17);
      for (let x = 0; x < WIDTH; x += 9) c.rect(x, 90 - ((x * 7) % 3), 6, 3, "#a8a090");
      c.sprite(SWORD, 42, 44, { w: "#e6fbff", g: "#4ab8e0", h: "#e0b84a", b: "#8a5a2a" }, 3);
      c.hills(97, 3, "#2a6a3c", 7, 9);
      c.tufts(107, 50, ["#2a6a3c", "#6fb85a"], 6, 9);
    },
  },
  "poke-mon-scarlet": {
    title: [
      ["Pokémon", 74],
      ["Scarlet", 68],
    ],
    at: "top",
    draw(c) {
      c.sky(["#8a1f2a", "#e0523c", "#ffa060", "#ffe0b0"], 0, 80);
      c.peak(60, 52, 82, 26, "#a85a44", "#7a3a34", null);
      c.rect(50, 50, 20, 7, "#ffb878");
      c.hills(80, 5, "#c98a4a", 6, 13);
      c.tower(18, 84, 10, 30, "#ffe6c0", "#d8a878", "#8a3a3a");
      c.roof(15, 40, 16, 13, "#c9352c", "#8a1f20");
      c.tower(8, 84, 7, 17, "#ffe6c0", "#d8a878", "#8a3a3a");
      c.tower(31, 84, 7, 17, "#ffe6c0", "#d8a878", "#8a3a3a");
      c.roof(6, 57, 11, 8, "#c9352c", "#8a1f20");
      c.roof(29, 57, 11, 8, "#c9352c", "#8a1f20");
      c.hills(88, 4, "#7a9a3f", 4, 15);
      c.road(89, 40, [3, 34], "#f0d09a", { bend: -20 });
      for (const [x, y] of [
        [62, 98],
        [74, 104],
        [8, 103],
      ])
        c.tree(x, y, 7, "#8fb04a", "#5a7a34", "#5a3a24");
    },
  },
  "poke-mon-legends-arceus": {
    title: [
      ["Pokémon Legends", 74],
      ["Arceus", 66],
    ],
    at: "top",
    draw(c) {
      c.sky(["#3a4a7a", "#8aa8d0", "#f0e6d0"], 0, 82);
      c.disc(40, 45, 12, "#c9b0f0", 5);
      c.disc(40, 45, 9, "#6a4ab0", 3);
      c.disc(40, 45, 5, "#1f1240", 1);
      c.line(33, 47, 30, 56, "#e6d8ff");
      c.line(46, 47, 49, 55, "#e6d8ff");
      c.peak(40, 54, 90, 40, "#8a94b0", "#5c6688", ["#ffffff", "#c9d6ea"], 0.42);
      c.hills(88, 4, "#6a8a5a", 5, 14);
      for (const x of [8, 16, 66, 74]) c.pine(x, 100, 20, "#3f6a4a", "#2a4a38");
      c.tufts(107, 80, ["#c9b86a", "#8a9a4a", "#e6d88a"], 8, 12);
    },
  },
  "poke-mon-legends-z-a": {
    title: [
      ["Pokémon Legends", 74],
      ["Z-A", 50],
    ],
    at: "top",
    draw(c) {
      c.sky(["#0c1a34", "#1f4a6a", "#4ab09a", "#d8ffd8"], 0, 88);
      c.stars(40, 3, 50);
      const at = (y) => 1.5 + ((y - 38) / 54) ** 2.2 * 20;
      for (let y = 38; y < 92; y++) {
        c.rect(40 - at(y), y, 2, 1, "#f0fff0");
        c.rect(40 + at(y) - 2, y, 2, 1, "#a8e0c9");
        if (y < 62 || y % 5 === 0)
          c.rect(40 - at(y), y, at(y) * 2, 1, y % 2 ? "#5a9a8a" : "#8ad0b8");
      }
      for (const [y, w] of [
        [62, 16],
        [76, 30],
      ])
        c.rect(40 - w / 2, y, w, 3, "#f0fff0");
      c.disc(40, 37, 2, "#ffffff");
      c.skyline(94, [6, 13], "#16303f", 12, "#ffe08a", [8, 13]);
      c.rect(0, 92, WIDTH, 15, "#10222e");
      for (let x = 4; x < WIDTH; x += 12) c.tree(x, 106, 5, "#3fa06a", "#256a4a", "#10222e");
    },
  },
  "poke-mon-pokopia": {
    title: [
      ["Pokémon", 74],
      ["Pokopia", 70],
    ],
    at: "top",
    draw(c) {
      c.sky(["#5fc0f0", "#b8ecff", "#fff6e0"], 0, 72);
      c.cloud(6, 48, 15, "#ffffff", "#d8f0fa");
      c.cloud(58, 54, 14, "#ffffff", "#d8f0fa");
      const block = (x, y, top, face, dark) => {
        c.rect(x, y, 10, 10, face);
        c.rect(x + 8, y, 2, 10, dark);
        c.rect(x, y, 10, 3, top);
      };
      const heights = [2, 2, 3, 1, 1, 2, 4, 3];
      heights.forEach((h, i) => {
        for (let n = 0; n < h; n++)
          block(i * 10, 97 - (h - 1 - n) * 10, n ? "#b8804a" : "#6fd05a", "#b8804a", "#8a5a30");
      });
      c.rect(30, 99, 20, 8, "#4ab8f0");
      c.rect(30, 99, 20, 1, "#d8f6ff");
      c.sprite(
        MUSHROOM_HOUSE,
        2,
        75,
        { r: "#c98ae0", w: "#ffe9ff", s: "#fff1cf", k: "#6b4a26", b: "#6fc3ea" },
        1.2,
      );
      c.tree(66, 67, 7, "#ff9ac0", "#d86a9a", "#7a4a2a");
      c.tufts(77, 0, ["#6fd05a"], 1);
      for (const [x, y, k] of [
        [24, 74, "#ffe04d"],
        [54, 84, "#ff6b9a"],
        [57, 85, "#ffffff"],
        [74, 74, "#ffe04d"],
      ]) {
        c.rect(x, y, 1, 4, "#3f9a40");
        c.sprite([".k.", "kkk", ".k."], x - 1, y - 2, { k });
      }
    },
  },
  "poke-mon-go": {
    title: [
      ["Pokémon", 74],
      ["Go", 34],
    ],
    at: "top",
    draw(c) {
      c.sky(["#4ab0e0", "#a8e6e0"], 0, 52);
      c.rect(0, 50, WIDTH, 57, "#9ade8a");
      c.disc(12, 66, 9, "#7acb74", 5);
      c.disc(70, 98, 16, "#5fc0e6", 8);
      c.road(50, 54, [3, 26], "#f0f6d0", { bend: -30, edge: ["#d8dca0", "#d8dca0"] });
      for (let y = 0; y < 5; y++) c.line(0, 72 + y, WIDTH, 60 + y, "#f0f6d0");
      for (let y = 0; y < 6; y++) c.line(0, 92 + y, WIDTH, 80 + y, "#f0f6d0");
      for (const [x, y, h] of [
        [4, 62, 8],
        [64, 60, 11],
        [20, 86, 12],
        [66, 80, 10],
      ]) {
        c.rect(x, y - h, 9, h, "#c9e6d8");
        c.rect(x + 6, y - h, 3, h, "#94c0b0");
      }
      c.disc(40, 97, 11, "#7ab8c0", 4);
      c.disc(40, 97, 8, "#d8fff6", 2);
      c.sprite(PIN_MARKER, 24, 62, { r: "#e8352c", w: "#ffffff" }, 3);
    },
  },
  fortnite: {
    title: [["Fortnite", 74]],
    at: "bottom",
    draw(c) {
      c.sky(["#3a1a8a", "#5a5ae0", "#5ac0ff", "#d8f6ff"], 0, 82);
      for (let y = 0; y < 70; y++) {
        const edge = 16 + Math.sin(y / 7) * 3;
        for (let x = 0; x < edge; x++) if ((x + y) % 3) c.dot(x, y, y % 4 ? "#7a3ad0" : "#a05af0");
      }
      c.sprite(
        [
          "..rrwwwwrr..",
          ".rrrwwwwrrr.",
          "rrrwwwwwwrrr",
          "rrrwwwwwwrrr",
          "k....kk....k",
          ".k...kk...k.",
          "..k.dddd.k..",
          "...kdddd....",
          "....dddd....",
          "....d..d....",
          "....d..d....",
        ],
        28,
        14,
        { r: "#ffb020", w: "#ffffff", k: "#2a1a4a", d: "#2a1a4a" },
        2,
      );
      c.sea(74, ["#3f9ae0", "#2a6ac0"], "#c9f0ff", 4);
      c.hills(74, 9, "#58c04a", 3, 13, 82);
      c.peak(62, 52, 76, 13, "#b8c0d8", "#7a84a8", ["#ffffff", "#d8e6f5"], 0.4);
      c.rect(26, 60, 9, 10, "#c98a4a");
      c.roof(23, 54, 15, 7, "#d8452c", "#9a2a20");
      c.tree(46, 74, 5, "#7fe05a", "#3a9a3f", "#5a3a20");
      c.tree(14, 77, 6, "#7fe05a", "#3a9a3f", "#5a3a20");
    },
  },
  roblox: {
    title: [["Roblox", 72]],
    at: "bottom",
    draw(c) {
      c.sky(["#4a9af0", "#a8dcff", "#e6f8ff"], 0, 84);
      c.cloud(8, 12, 18, "#ffffff", "#d0e8f8");
      c.cloud(52, 20, 16, "#ffffff", "#d0e8f8");
      const brick = (x, y, w, h, [face, dark, light]) => {
        c.rect(x, y, w, h, face);
        c.rect(x + w - 3, y, 3, h, dark);
        c.rect(x, y, w, 2, light);
        for (let i = x + 2; i < x + w - 3; i += 6) c.rect(i, y - 2, 3, 2, light);
      };
      const [red, blue, yellow, green] = [
        ["#e0352c", "#a01f1c", "#ff7a6a"],
        ["#2a6ae0", "#1a4298", "#6fa0ff"],
        ["#ffc82a", "#c98a10", "#ffe68a"],
        ["#3fb04a", "#267a34", "#8ae08a"],
      ];
      brick(0, 76, 80, 31, green);
      brick(6, 62, 20, 14, blue);
      brick(26, 62, 26, 14, red);
      brick(52, 62, 20, 14, yellow);
      brick(16, 48, 26, 14, yellow);
      brick(42, 48, 20, 14, blue);
      brick(26, 34, 26, 14, red);
      c.rect(38, 14, 2, 18, "#4a4a5a");
      for (let i = 0; i < 9; i++) c.rect(40, 14 + i, 14 - i, 1, "#ffffff");
    },
  },
  valorant: {
    title: [["Valorant", 74]],
    at: "bottom",
    draw(c) {
      c.sky(["#ff5a5f", "#ff8a7a", "#ffd8c0"], 0, 84);
      for (let y = 0; y < 84; y++) c.rect(54 + y * 0.4, y, 30, 1, "#e0383f");
      c.skyline(84, [22, 40], "#8a2a3a", 14, null, [10, 18]);
      c.rect(0, 80, WIDTH, 27, "#1c2836");
      const crate = (x, y, s, face, dark) => {
        c.rect(x, y, s, s, face);
        c.rect(x, y, s, 2, "#e6f0ea");
        c.line(x, y + 2, x + s - 1, y + s - 1, dark, 2);
        c.line(x + s - 2, y + 2, x, y + s - 1, dark, 2);
      };
      crate(4, 60, 21, "#6fa8a0", "#3f6a68");
      crate(10, 42, 18, "#8ac0b4", "#4f8480");
      crate(56, 62, 19, "#6fa8a0", "#3f6a68");
      c.sprite(
        [
          "...y...",
          "..yyy..",
          "..yky..",
          ".yykyy.",
          ".yykyy.",
          ".yykyy.",
          "..yky..",
          "..yky..",
          "...y...",
          "...y...",
          "...y...",
        ],
        34,
        48,
        { y: "#e6fff6", k: "#2fd0c0" },
        2,
      );
      for (const r of [15, 19])
        for (let a = 0; a < 6.3; a += 0.06)
          c.dot(41 + Math.cos(a) * r, 73 + Math.sin(a) * r * 0.3, "#2fd0c0");
    },
  },
  "genshin-impact": {
    title: [
      ["Genshin", 72],
      ["Impact", 60],
    ],
    at: "top",
    draw(c) {
      c.sky(["#3a7ad8", "#8ac8ff", "#ffe6f0"], 0, 80);
      c.cloud(6, 60, 18, "#ffffff", "#dce8fa");
      c.floating(48, 64, 26, "#7fd06a", "#a89a90", "#7a6e6a");
      c.tower(58, 63, 6, 13, "#fff6e6", "#d8c8b0", "#7a8ab0");
      c.roof(55, 43, 12, 8, "#4a7ad0", "#30549a");
      c.hills(80, 7, "#7fc86a", 6, 12);
      c.hills(88, 5, "#4f9f55", 3, 17);
      const mill = [24, 72];
      c.rect(21, 72, 7, 20, "#fff1da");
      c.rect(26, 72, 2, 20, "#d8c0a0");
      c.roof(19, 65, 11, 7, "#d8703c", "#a04a28");
      for (const [dx, dy] of [
        [12, -7],
        [7, 12],
        [-12, 7],
        [-7, -12],
      ]) {
        c.line(mill[0], mill[1], mill[0] + dx, mill[1] + dy, "#8a5a3a", 1);
        c.line(
          mill[0] + dx * 0.4 + 1,
          mill[1] + dy * 0.4 + 1,
          mill[0] + dx,
          mill[1] + dy,
          "#ffffff",
          2,
        );
      }
      for (const [x, y] of [
        [8, 96],
        [36, 100],
        [60, 95],
        [72, 102],
        [46, 104],
        [18, 104],
      ])
        c.sprite([".w.", "wyw", ".w."], x, y, { w: "#ffffff", y: "#ffd84a" });
      c.tufts(107, 50, ["#3a8a48", "#a8e08a"], 5, 7);
    },
  },
  "world-of-warcraft": {
    title: [
      ["World of", 56],
      ["Warcraft", 74],
    ],
    at: "top",
    draw(c) {
      c.sky(["#1a1030", "#4a2a4a", "#c96a3a", "#ffc05a"], 0, 78);
      c.peak(12, 44, 84, 26, "#5a3a4a", "#3a2434", null);
      c.peak(70, 48, 84, 24, "#5a3a4a", "#3a2434", null);
      c.rect(18, 50, 9, 46, "#6a6478");
      c.rect(53, 50, 9, 46, "#4c465a");
      c.rect(14, 44, 52, 8, "#7a7488");
      c.rect(14, 44, 52, 2, "#a8a2b8");
      for (const x of [16, 28, 40, 52, 62]) c.rect(x, 40, 3, 4, "#7a7488");
      c.disc(40, 74, 13, "#1f7a4a", 22);
      c.disc(40, 74, 10, "#4ae07a", 18);
      for (let a = 0; a < 19; a += 0.05)
        c.dot(40 + Math.cos(a) * a * 0.55, 74 + Math.sin(a) * a * 0.95, "#d8ffd0");
      c.rect(27, 52, 26, 1, "#3a3448");
      c.rect(0, 95, WIDTH, 12, "#3a2a24");
      for (let n = 0; n < 4; n++)
        c.rect(16 - n * 3, 92 + n * 4, 48 + n * 6, 4, n % 2 ? "#5a5468" : "#7a7488");
      for (const x of [9, 68]) {
        c.rect(x, 84, 3, 12, "#2a2030");
        c.disc(x + 1, 81, 3, "#ff8a2a");
        c.disc(x + 1, 82, 1, "#ffe9a0");
      }
    },
  },
  "uncharted-4-a-thief-s-end": {
    title: [
      ["Uncharted 4", 72],
      ["A Thief's End", 74],
    ],
    at: "top",
    draw(c) {
      c.sky(["#1f3a5a", "#4a90b0", "#ffd8a0"], 0, 80);
      c.disc(40, 66, 9, "#fff1c9");
      c.sea(80, ["#e0b080", "#3f90a0", "#1a4a60"], "#ffe6c0", 5);
      c.peak(40, 58, 84, 9, "#5f8a88", "#45706f", null);
      const cliff = (from, to, face, dark, grass) => {
        for (let y = 52; y < HEIGHT; y++) {
          const w = 21 + Math.sin(y / 4) * 2 + (y - 52) * 0.1;
          for (let i = 0; i < w; i++)
            c.dot(
              from + (to - from) * (i / WIDTH),
              y,
              (y + (i > w * 0.6 ? 3 : 0)) % 9 < 1 || i > w * 0.75 ? dark : face,
            );
        }
        for (let i = 0; i < 24; i++)
          c.rect(
            from + (to - from) * (i / WIDTH),
            50 - Math.round(Math.sin(i / 4) * 1.5),
            1,
            4 + (i % 3),
            grass,
          );
      };
      cliff(0, WIDTH, "#6a5a48", "#4a3e34", "#5f9a4a");
      cliff(WIDTH - 1, -1, "#6a5a48", "#4a3e34", "#5f9a4a");
      for (let x = 21; x < 59; x++) {
        const sag = Math.round((1 - ((x - 40) / 19) ** 2) * 6);
        c.dot(x, 47 + sag, "#3a2418");
        c.rect(x, 53 + sag, 1, 2, x % 3 ? "#a87a4a" : "#5a3a20");
        if (x % 5 === 0) c.rect(x, 47 + sag, 1, 6, "#3a2418");
      }
      for (const x of [21, 58]) c.rect(x, 45, 1, 9, "#3a2418");
      c.sprite(BOAT, 32, 78, { m: "#3a2418", w: "#fff1da", r: "#8a3a20" });
      c.palm(7, 52, 12, "#2a4a2c", 3);
    },
  },
  "ghost-of-yo-tei": {
    title: [
      ["Ghost of", 56],
      ["Yōtei", 62],
    ],
    at: "top",
    draw(c) {
      c.sky(["#5a1f1a", "#c9452c", "#ff9a4a", "#ffe0a0"], 0, 82);
      c.disc(22, 56, 8, "#fff1c9");
      c.peak(46, 44, 86, 44, "#5a5a7a", "#3a3a5a", ["#fff6f0", "#d8c4cc"], 0.34);
      c.hills(86, 4, "#a83a20", 5, 15);
      c.tufts(107, 170, ["#ffd06a", "#e08a2a", "#c9582a", "#fff1b0"], 3, 18);
      c.sprite(WANDERER, 30, 68, { s: "#d8b878", d: "#1a1420", r: "#8a1f1a", k: "#1a1420" }, 2);
      c.tufts(108, 60, ["#ffd06a", "#c9582a"], 8, 10);
      const roll = dice(4);
      for (let n = 0; n < 16; n++) c.rect(roll() * WIDTH, 40 + roll() * 55, 2, 1, "#ffe08a");
    },
  },
  "gran-turismo-7": {
    title: [
      ["Gran", 40],
      ["Turismo 7", 74],
    ],
    at: "top",
    draw(c) {
      c.sky(["#16203a", "#3f5f90", "#d8a08a", "#ffe6c0"], 0, 66);
      c.hills(64, 7, "#3a4a5a", 4, 12);
      c.hills(69, 4, "#2a5a3c", 9, 15);
      c.road(66, 56, [4, 110], "#3a3d48", { edge: ["#d8352c", "#f4f6fb"], bend: -46 });
      c.rect(2, 58, 20, 7, "#f4f6fb");
      checkers(c, 3, 59, 18, 5, 2, ["#16203a", "#f4f6fb"]);
      c.rect(4, 65, 1, 8, "#f4f6fb");
      c.rect(19, 65, 1, 8, "#f4f6fb");
      c.sprite(
        [
          "......bbbbbbb......",
          "....bbkkkkkkkbb....",
          "...bkkkkkkkkkkkb...",
          ".bbbbbbbbbbbbbbbbb.",
          "bblllbbbbbbbbblllbb",
          "bblllbbkkkkkbblllbb",
          "bbbbbbbbbbbbbbbbbbb",
          "bkkkkkkkkkkkkkkkkkb",
          ".kkk...........kkk.",
        ],
        11,
        78,
        { b: "#2a6ae0", k: "#10131c", l: "#fff6c9" },
        3,
      );
    },
  },
  "demon-s-souls-2": {
    title: [
      ["Demon's", 72],
      ["Souls", 56],
    ],
    at: "top",
    draw(c) {
      c.sky(["#0c1016", "#26323c", "#5f7078", "#a8b0a4"], 0, 88);
      c.tower(8, 96, 12, 44, "#3a464e", "#28323a", "#d8c06a");
      c.tower(58, 96, 14, 40, "#3a464e", "#28323a", "#d8c06a");
      c.roof(5, 43, 18, 9, "#28323a", "#1a2228");
      c.roof(55, 47, 20, 9, "#28323a", "#1a2228");
      c.tower(20, 96, 38, 32, "#4a5860", "#35424a");
      c.disc(39, 82, 11, "#1a2228", 14);
      for (let y = 69; y < 98; y++)
        for (let x = 29; x < 50; x++) {
          const inside = ((x - 39) / 9.4) ** 2 + ((Math.min(y, 82) - 82) / 12.4) ** 2 <= 1;
          const wave = Math.sin(x * 0.9 + y * 0.35) + Math.sin(y * 0.5 - x * 0.4);
          if (inside) c.dot(x, y, wave > 0.5 ? "#f4f6e6" : wave > -0.6 ? "#d0d8c9" : "#a8b8b0");
        }
      c.rect(0, 96, WIDTH, 11, "#1a2228");
      for (let n = 0; n < 3; n++)
        c.rect(26 - n * 5, 95 + n * 4, 26 + n * 10, 4, n % 2 ? "#3a464e" : "#5f6e76");
      for (const x of [16, 61]) {
        c.rect(x, 86, 2, 12, "#10151a");
        c.disc(x + 1, 83, 3, "#ff8a2a");
        c.disc(x + 1, 84, 1, "#fff1b0");
      }
      c.sprite(
        SWORD.slice(0, 18).reverse(),
        35,
        66,
        { w: "#2a343c", g: "#1a2228", h: "#6a5a3a", b: "#3a2f20" },
        1.4,
      );
    },
  },
  "wii-sports": {
    title: [["Wii Sports", 74]],
    at: "top",
    draw(c) {
      c.sky(["#1f7ac0", "#4ab0e6", "#c9f0ff"], 0, 60);
      for (let y = 56; y < HEIGHT; y++) {
        const w = 30 + ((y - 56) / 51) * 78;
        c.rect(0, y, WIDTH, 1, "#2f86b8");
        for (let i = 0; i < 8; i++)
          c.rect(40 - w / 2 + (w * i) / 8, y, Math.ceil(w / 8), 1, i % 2 ? "#e6b878" : "#f0c88a");
        c.rect(40 - w / 2 - 3, y, 3, 1, "#1f5a80");
        c.rect(40 + w / 2, y, 3, 1, "#1f5a80");
      }
      c.rect(14, 34, 52, 24, "#12466e");
      c.rect(14, 34, 52, 2, "#ffffff");
      c.rect(14, 34, 2, 24, "#ffffff");
      c.rect(64, 34, 2, 24, "#ffffff");
      for (const [x, y] of [
        [24, 40],
        [32, 40],
        [41, 40],
        [50, 40],
        [28, 44],
        [36, 44],
        [45, 44],
        [32, 48],
        [41, 48],
        [36, 52],
      ]) {
        c.sprite(PIN, x - 1, y, { w: "#0c3050", r: "#0c3050" }, 1.4);
        c.sprite(PIN, x, y, { w: "#ffffff", r: "#e0352c" }, 1.3);
      }
      c.disc(41, 88, 13, "#8a1f4a");
      c.disc(39, 86, 11, "#d8407a");
      c.disc(34, 80, 3, "#ffc0d8");
      for (const [x, y] of [
        [40, 82],
        [45, 83],
        [43, 88],
      ])
        c.disc(x, y, 1, "#4a0f28");
    },
  },
  "splatoon-3": {
    title: [["Splatoon 3", 74]],
    at: "bottom",
    draw(c) {
      c.sky(["#1a1030", "#3a2060"], 0, HEIGHT);
      c.skyline(84, [18, 44], "#5a3a80", 17, "#ffe04d", [9, 16]);
      c.rect(0, 80, WIDTH, 27, "#241640");
      splat(c, 20, 26, 11, "#ffe92a", 3);
      splat(c, 58, 18, 9, "#4a3aff", 8);
      splat(c, 60, 58, 14, "#ffe92a", 12);
      splat(c, 22, 66, 12, "#4a3aff", 5);
      splat(c, 40, 42, 6, "#ff4ab0", 9);
      for (const [x, y, h, k] of [
        [14, 34, 16, "#ffe92a"],
        [24, 34, 9, "#ffe92a"],
        [54, 70, 12, "#ffe92a"],
        [66, 68, 18, "#ffe92a"],
        [18, 76, 10, "#4a3aff"],
      ]) {
        c.rect(x, y, 2, h, k);
        c.disc(x + 1, y + h, 1, k);
      }
      for (const [x, y] of [
        [16, 21],
        [55, 52],
        [18, 60],
      ])
        c.disc(x, y, 2, "#ffffff");
    },
  },
  "league-of-legends": {
    title: [
      ["League of", 60],
      ["Legends", 70],
    ],
    at: "top",
    draw(c) {
      c.sky(["#0a1a2a", "#0f3040", "#1a4a40"], 0, 60);
      c.stars(24, 21, 44);
      // The map, seen from above and a little from the side: a square standing on its corner.
      const at = (u, v) => [40 + (u - v) * 36, 48 + (u + v) * 27];
      for (let y = 46; y < 104; y++)
        for (let x = 0; x < WIDTH; x++) {
          const a = (x - 40) / 36;
          const b = (y - 48) / 27;
          const u = (a + b) / 2;
          const v = (b - a) / 2;
          if (u < 0 || v < 0 || u > 1 || v > 1) continue;
          const edge = Math.min(u, v, 1 - u, 1 - v);
          const lane = (edge > 0.05 && edge < 0.13) || Math.abs(u + v - 1) < 0.07;
          const river = Math.abs(u - v) < 0.08 + Math.sin(u * 14) * 0.015;
          const trees = Math.sin(u * 31) + Math.sin(v * 29 + u * 9) > 0.7;
          c.dot(x, y, lane ? "#d8b878" : river ? "#3aa0c8" : trees ? "#1f5a34" : "#347a40");
        }
      for (let x = 4; x <= 76; x++) {
        const y = 75 + Math.round((1 - Math.abs(x - 40) / 36) * 27);
        c.rect(x, y, 1, 5, x < 40 ? "#3a2a1c" : "#281c14");
      }
      for (const [side, bright, dark] of [
        [0, "#5ad0ff", "#1f6ab0"],
        [1, "#ff6a5a", "#a82a2a"],
      ]) {
        const spots = [
          [0.09, 0.91],
          [0.09, 0.62],
          [0.38, 0.91],
          [0.33, 0.67],
        ];
        for (const [n, [u, v]] of spots.entries()) {
          const [x, y] = at(side ? 1 - u : u, side ? 1 - v : v).map(Math.round);
          const base = n === 0;
          c.disc(x, y, base ? 6 : 2, dark, base ? 4 : 1);
          c.rect(x - 1, y - (base ? 9 : 6), 3, base ? 9 : 6, "#c9d0d8");
          c.disc(x, y - (base ? 11 : 7), base ? 3 : 1, bright);
        }
      }
    },
  },
  "luigi-s-mansion-3": {
    title: [
      ["Luigi's", 52],
      ["Mansion 3", 68],
    ],
    at: "top",
    draw(c) {
      c.sky(["#0a0a24", "#1f1f5a", "#4a3a8a", "#8a5ab0"], 0, 90);
      c.disc(66, 48, 7, "#ffe9b0");
      c.rect(20, 42, 34, 54, "#3a2a5a");
      c.rect(44, 42, 10, 54, "#2a1e44");
      c.roof(16, 34, 42, 9, "#2a6a4a", "#1a4430");
      for (let y = 47; y < 84; y += 8)
        for (let x = 24; x < 50; x += 7) c.rect(x, y, 3, 4, (x + y) % 5 ? "#ffd84a" : "#5a4a80");
      c.rect(12, 62, 8, 34, "#33244f");
      c.rect(54, 60, 9, 36, "#241a3a");
      c.rect(32, 86, 10, 10, "#7ae08a");
      c.rect(28, 84, 18, 2, "#ffd84a");
      c.hills(96, 3, "#14122c", 5, 9);
      c.sprite(GHOST, 2, 72, { w: "#c9f6e0", k: "#1a2a4a", p: "#ff8ab0" }, 1.6);
      c.sprite(GHOST, 58, 82, { w: "#e6d0ff", k: "#1a2a4a", p: "#ff8ab0" }, 1.2);
    },
  },
  "fire-emblem-three-houses": {
    title: [
      ["Fire Emblem", 74],
      ["Three Houses", 74],
    ],
    at: "top",
    draw(c) {
      c.sky(["#2a3a6a", "#7a9ad0", "#ffe6c9"], 0, 84);
      c.peak(66, 44, 86, 22, "#8a94b4", "#626c90", ["#ffffff", "#d0daea"], 0.3);
      c.tower(28, 90, 24, 26, "#e6dcc8", "#b8ac96", "#5a5a7a");
      c.tower(20, 90, 9, 36, "#e6dcc8", "#b8ac96", "#5a5a7a");
      c.tower(51, 90, 9, 36, "#e6dcc8", "#b8ac96", "#5a5a7a");
      c.roof(18, 43, 13, 10, "#5a6a9a", "#3f4a74");
      c.roof(49, 43, 13, 10, "#5a6a9a", "#3f4a74");
      c.roof(26, 54, 28, 10, "#5a6a9a", "#3f4a74");
      c.disc(40, 72, 4, "#8ad0f0");
      c.rect(36, 80, 8, 10, "#5a3a2a");
      c.hills(91, 3, "#5a8a4a", 4, 14);
      [
        ["#c9252c", 6],
        ["#2a4ab0", 33],
        ["#e0b02a", 60],
      ].forEach(([color, x]) => {
        c.rect(x - 1, 70 + 6, 1, 31, "#4a3420");
        c.rect(x - 2, 76, 18, 1, "#4a3420");
        c.rect(x, 77, 14, 19, color);
        for (let i = 0; i < 7; i++) c.rect(x + i, 96, 1, i, color);
        for (let i = 0; i < 7; i++) c.rect(x + 13 - i, 96, 1, i, color);
        c.sprite(["..w..", ".www.", "wwwww", ".www.", "..w.."], x + 5, 83, { w: "#fff6e0" });
      });
    },
  },
  "donkey-kong-bananza": {
    title: [
      ["Donkey Kong", 74],
      ["Bananza", 70],
    ],
    at: "top",
    draw(c) {
      c.sky(["#2a1a4a", "#5a2a6a", "#a83a6a"], 0, HEIGHT);
      const roll = dice(6);
      for (let x = 0; x < WIDTH; x++) {
        c.rect(x, 0, 1, 40 + Math.round(Math.sin(x / 5) * 3 + roll() * 3), "#3a2450");
        c.rect(x, 90 - Math.round(Math.sin(x / 7) * 4 + roll() * 2), 1, 40, "#6a3a2a");
      }
      c.speckle(2, 38, 50, ["#4c3064", "#2a1a3c"], 8);
      c.speckle(92, 107, 60, ["#8a5236", "#4a2820"], 9);
      for (const [x, y, k] of [
        [8, 86, "#ffd83a"],
        [64, 84, "#ffd83a"],
        [72, 90, "#5ae0d0"],
        [18, 92, "#5ae0d0"],
      ])
        c.sprite(["..k..", ".kwk.", "kkwkk", "kkkkk", ".kkk."], x, y, { k, w: "#ffffff" });
      for (const [x, y, s] of [
        [14, 58, 3],
        [66, 56, 4],
        [58, 68, 2],
        [22, 72, 2],
      ])
        c.rect(x, y, s, s, "#8a5236");
      for (let a = 0; a < 6.3; a += 0.52)
        c.line(
          40 + Math.cos(a) * 19,
          68 + Math.sin(a) * 19,
          40 + Math.cos(a) * 26,
          68 + Math.sin(a) * 26,
          "#ffe9a0",
          2,
        );
      c.disc(40, 68, 17, "#ff9a3c");
      c.disc(40, 68, 14, "#c94a5a");
      c.sprite(BANANAS, 27, 56, { y: "#ffe04d", o: "#d8a020", k: "#5a3a1a" }, 2.2);
    },
  },
  "metroid-prime": {
    title: [
      ["Metroid", 74],
      ["Prime", 54],
    ],
    at: "top",
    draw(c) {
      c.sky(["#06101c", "#0f2f44", "#1f6a70", "#8ad0b0"], 0, 84);
      c.stars(30, 9, 44);
      c.disc(58, 54, 9, "#c9e6d0");
      c.disc(61, 52, 8, "#8ab8b0");
      c.peak(14, 52, 92, 22, "#1f4a54", "#143038", ["#d8fff6", "#8ac0c0"], 0.18);
      c.peak(72, 60, 92, 22, "#1f4a54", "#143038", ["#d8fff6", "#8ac0c0"], 0.18);
      c.tower(33, 90, 14, 22, "#4a7a78", "#305a5c");
      c.disc(39, 82, 4, "#0c1c24", 6);
      c.disc(39, 82, 2, "#4ae0ff", 4);
      c.hills(90, 3, "#c9ecec", 4, 11);
      c.speckle(93, 107, 40, ["#8ac0c8", "#ffffff"], 5);
      for (const [x, y] of [
        [29, 72],
        [49, 72],
        [29, 92],
        [49, 92],
      ]) {
        c.rect(x < 40 ? x : x - 4, y, 5, 1, "#ffb03a");
        c.rect(x, y < 80 ? y : y - 4, 1, 5, "#ffb03a");
      }
      for (let y = 0; y < HEIGHT; y++) {
        const t = Math.abs(y - 60) / 60;
        const w = Math.round(t ** 3 * 13) + 2;
        c.rect(0, y, w, 1, "#0a141c");
        c.rect(WIDTH - w, y, w, 1, "#0a141c");
        c.dot(w, y, "#3fb8a0");
        c.dot(WIDTH - w - 1, y, "#3fb8a0");
      }
    },
  },
  "kirby-and-the-forgotten-land": {
    title: [
      ["Kirby and the", 72],
      ["Forgotten Land", 74],
    ],
    at: "top",
    draw(c) {
      c.sky(["#3fa0e6", "#a0dcff", "#fff1e0"], 0, 82);
      c.cloud(50, 40, 18, "#ffffff", "#d8ecfa");
      c.skyline(84, [20, 42], "#8ab8b0", 13, "#c9e6d8", [9, 14]);
      c.skyline(88, [8, 22], "#5a9a8a", 6, "#a0d0b8", [10, 15]);
      for (const [x, y, h] of [
        [10, 54, 16],
        [32, 60, 12],
        [58, 52, 18],
        [72, 62, 12],
      ]) {
        c.rect(x, y, 1, h, "#3f8a4a");
        c.rect(x + 2, y, 1, h * 0.6, "#5fb85a");
      }
      c.hills(88, 4, "#6fc85a", 3, 14);
      c.road(89, 40, [8, 46], "#8a94a0", { stripe: "#ffffff" });
      c.tufts(107, 90, ["#4fa84a", "#9ae070"], 5, 9);
      c.tree(9, 98, 7, "#8fe06a", "#4aa048", "#6b4a2a");
      c.tree(72, 99, 8, "#8fe06a", "#4aa048", "#6b4a2a");
      c.sprite(STAR, 27, 72, { y: "#ffd83a" }, 2);
      for (const [x, y] of [
        [22, 100],
        [57, 101],
        [64, 92],
        [16, 90],
      ])
        c.sprite([".p.", "pyp", ".p."], x, y, { p: "#ff8ac0", y: "#fff1a0" });
    },
  },
};
