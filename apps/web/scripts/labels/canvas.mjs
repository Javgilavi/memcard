/** The pixels a label is drawn with: 80 × 107 of them, eight to a side in the file. */
export const WIDTH = 80;
export const HEIGHT = 107;

const rgb = (hex) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));

/** The same "random" numbers each time, so that a label only changes when its drawing does. */
export function dice(seed) {
  let state = seed * 2654435761;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Where a step between two colours turns into the next: the old way to paint a sky with few. */
const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

export function canvas() {
  const pixels = Buffer.alloc(WIDTH * HEIGHT * 3);

  const c = {
    pixels,
    dot(x, y, color) {
      const [px, py] = [Math.round(x), Math.round(y)];
      if (px < 0 || py < 0 || px >= WIDTH || py >= HEIGHT) return;
      pixels.set(rgb(color), (py * WIDTH + px) * 3);
    },
    rect(x, y, w, h, color) {
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) c.dot(x + i, y + j, color);
    },
    line(x0, y0, x1, y1, color, thick = 1) {
      const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
      for (let s = 0; s <= steps; s++) {
        const x = x0 + ((x1 - x0) * s) / steps;
        const y = y0 + ((y1 - y0) * s) / steps;
        c.rect(Math.round(x), Math.round(y), thick, thick, color);
      }
    },
    disc(x, y, r, color, ry = r) {
      for (let j = -ry; j <= ry; j++)
        for (let i = -r; i <= r; i++)
          if ((i / (r + 0.3)) ** 2 + (j / (ry + 0.3)) ** 2 <= 1) c.dot(x + i, y + j, color);
    },
    /** From the first colour to the last, top to bottom, and on with the last below that. */
    sky(colors, from = 0, to = HEIGHT) {
      c.rect(0, to, WIDTH, HEIGHT - to, colors.at(-1));
      for (let y = from; y < to; y++) {
        const at = ((y - from) / (to - from)) * (colors.length - 1);
        const [step, rest] = [Math.floor(at), at - Math.floor(at)];
        for (let x = 0; x < WIDTH; x++) {
          const next = rest > (BAYER[y % 4][x % 4] + 0.5) / 16;
          c.dot(x, y, colors[Math.min(step + (next ? 1 : 0), colors.length - 1)]);
        }
      }
    },
    stars(count, seed, below = HEIGHT, colors = ["#ffffff", "#c9d6ff"]) {
      const roll = dice(seed);
      for (let n = 0; n < count; n++) {
        const [x, y] = [roll() * WIDTH, roll() * below];
        const color = colors[Math.floor(roll() * colors.length)];
        c.dot(x, y, color);
        if (roll() > 0.86)
          for (const [i, j] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ])
            c.dot(x + i, y + j, color);
      }
    },
    /** A line of hills, dunes or treetops, down to the bottom. */
    hills(y, height, color, seed, wide = 14, to = HEIGHT) {
      const roll = dice(seed);
      const parts = [1, 2.3, 4.1].map((f) => [f / wide, roll() * 7, height / (f * 1.4)]);
      for (let x = 0; x < WIDTH; x++) {
        const top = y - parts.reduce((sum, [f, p, a]) => sum + Math.sin(x * f + p) * a, 0);
        c.rect(x, Math.round(top), 1, Math.max(to - Math.round(top), 0), color);
      }
    },
    /** A mountain with its lit and its dark side, and snow on top. */
    peak(x, top, base, half, light, dark, snow, line = 0.3) {
      const roll = dice(x * 31 + top);
      for (let y = top; y < base; y++) {
        const reach = ((y - top) / (base - top)) * half;
        const ridge = x + Math.sin(y / 3) * 1.4;
        for (let i = Math.round(x - reach); i <= x + reach; i++)
          c.dot(i, y, i < ridge ? light : dark);
        if (!snow) continue;
        const melted = (y - top) / (base - top) - line;
        for (let i = Math.round(x - reach); i <= x + reach; i++)
          if (melted < 0 || (melted < 0.12 && roll() > melted * 9 + 0.1))
            c.dot(i, y, i < ridge ? snow[0] : snow[1]);
      }
    },
    cloud(x, y, w, color, shade) {
      const h = Math.max(Math.round(w / 6), 2);
      c.rect(x, y, w, h, color);
      c.disc(x + w * 0.32, y, Math.round(w * 0.18), color);
      c.disc(x + w * 0.62, y - 1, Math.round(w * 0.24), color);
      c.disc(x, y + h / 2, Math.floor(h / 2), color);
      c.disc(x + w, y + h / 2, Math.floor(h / 2), color);
      if (shade) c.rect(x, y + h - 1, w, 1, shade);
    },
    skyline(base, [low, high], color, seed, windows, [narrow, broad] = [5, 11]) {
      const roll = dice(seed);
      for (let x = -2; x < WIDTH; ) {
        const w = Math.round(narrow + roll() * (broad - narrow));
        const h = Math.round(low + roll() * (high - low));
        c.rect(x, base - h, w, h, color);
        if (roll() > 0.6) c.rect(x + Math.floor(w / 2), base - h - 4, 1, 4, color);
        if (windows)
          for (let j = base - h + 2; j < base - 1; j += 3)
            for (let i = x + 1; i < x + w - 1; i += 2) if (roll() > 0.55) c.dot(i, j, windows);
        x += w + (roll() > 0.7 ? 1 : 0);
      }
    },
    palm(x, base, h, color, lean = 4) {
      for (let s = 0; s <= h; s++)
        c.rect(x + (lean * s * s) / (h * h), base - s, s < h * 0.4 ? 2 : 1.4, 1, color);
      const [tx, ty] = [x + lean, base - h];
      for (const [dx, dy] of [
        [-9, 4],
        [-7, -2],
        [-3, -5],
        [3, -5],
        [8, -2],
        [10, 4],
        [-5, 8],
        [6, 8],
      ])
        for (let s = 0; s <= 10; s++) {
          const t = s / 10;
          c.rect(tx + dx * t, ty + dy * t + t * t * 3 - 1, 2, t > 0.75 ? 1 : 2, color);
        }
    },
    pine(x, base, h, color, dark) {
      for (let s = 0; s < h; s++) {
        const reach = Math.floor(((s % 5) + s * 0.55) * 0.42) + 1;
        c.rect(x - reach, base - h + s, reach, 1, color);
        c.rect(x, base - h + s, reach, 1, dark ?? color);
      }
      c.rect(x - 1, base, 2, 2, dark ?? color);
    },
    tree(x, base, r, leaf, shade, trunk) {
      c.rect(x - 1, base - r, Math.max(Math.round(r / 3), 2), r, trunk);
      c.disc(x, base - r - r * 0.7, r, shade);
      c.disc(x - r * 0.25, base - r - r, Math.round(r * 0.72), leaf);
    },
    sea(y, colors, foam, seed, to = HEIGHT) {
      c.sky(colors, y, to);
      const roll = dice(seed);
      for (let n = 0; n < (to - y) * 1.6; n++) {
        const at = y + 1 + roll() * (to - y - 1);
        c.rect(roll() * WIDTH, at, 2 + ((at - y) / (to - y)) * 6 * roll(), 1, foam);
      }
    },
    /** A road that runs to the horizon. */
    road(horizon, at, [far, near], color, { edge, stripe, bend = 0 } = {}) {
      for (let y = horizon; y < HEIGHT; y++) {
        const t = (y - horizon) / (HEIGHT - horizon);
        const w = far + (near - far) * t;
        const x = at + bend * (1 - t) ** 2 * Math.sin(t * 4) - w / 2;
        const odd = Math.floor(9 / (t + 0.12)) % 2 === 0;
        c.rect(x, y, Math.round(w), 1, color);
        if (edge) {
          const e = Math.max(Math.round(w * 0.07), 1);
          c.rect(x, y, e, 1, odd ? edge[0] : edge[1]);
          c.rect(x + w - e, y, e, 1, odd ? edge[0] : edge[1]);
        }
        if (stripe && odd)
          c.rect(x + w / 2 - w * 0.02, y, Math.max(Math.round(w * 0.05), 1), 1, stripe);
      }
    },
    /** Rows of letters, each a colour of `palette`; a space or a dot is see-through. */
    sprite(rows, x, y, palette, scale = 1) {
      rows.forEach((row, j) => {
        [...row].forEach((key, i) => {
          if (palette[key]) c.rect(x + i * scale, y + j * scale, scale, scale, palette[key]);
        });
      });
    },
    /** Grass, reeds or fire: tufts of a few heights along a line. */
    tufts(y, count, colors, seed, tall = 5) {
      const roll = dice(seed);
      for (let n = 0; n < count; n++) {
        const [x, h] = [roll() * WIDTH, 2 + roll() * (tall - 2)];
        const color = colors[Math.floor(roll() * colors.length)];
        const lean = roll() * 3 - 1.5;
        c.line(x, y + roll() * 3, x + lean, y - h, color);
      }
    },
    speckle(y, to, count, colors, seed) {
      const roll = dice(seed);
      for (let n = 0; n < count; n++)
        c.rect(
          roll() * WIDTH,
          y + roll() * (to - y),
          1 + roll() * 2,
          1,
          colors[Math.floor(roll() * colors.length)],
        );
    },
    /** A piece of land in the air. */
    floating(x, y, w, grass, rock, dark) {
      const roll = dice(x * 7 + y);
      for (let i = 0; i < w; i++) {
        const t = Math.abs(i - w / 2) / (w / 2);
        const depth = Math.round((1 - t * t) * w * 0.45 + roll() * 3);
        c.rect(x + i, y, 1, depth, i < w * 0.55 ? rock : dark);
      }
      c.rect(x, y - 1, w, 2, grass);
      for (let i = 0; i < w; i += 3) c.dot(x + i, y + 1 + Math.round(roll()), grass);
    },
    tower(x, base, w, h, color, dark, light) {
      c.rect(x, base - h, w, h, color);
      c.rect(x + Math.ceil(w * 0.65), base - h, Math.floor(w * 0.35), h, dark);
      for (let i = -1; i < w + 1; i += 2) c.rect(x + i, base - h - 2, 1, 2, color);
      c.rect(x - 1, base - h, w + 2, 1, color);
      if (light)
        for (let j = base - h + 4; j < base - 4; j += 7)
          c.rect(x + Math.floor(w / 2) - 1, j, 1, 2, light);
    },
    roof(x, y, w, h, color, dark) {
      for (let s = 0; s < h; s++) {
        const reach = ((s + 1) / h) * (w / 2);
        c.rect(x + w / 2 - reach, y + s, Math.round(reach), 1, color);
        c.rect(x + w / 2, y + s, Math.round(reach), 1, dark);
      }
    },
    planet(x, y, r, light, dark, spots) {
      c.disc(x, y, r, dark);
      for (let j = -r; j <= r; j++)
        for (let i = -r; i <= r; i++)
          if (
            i * i + j * j <= (r + 0.3) ** 2 &&
            (i + r * 0.35) ** 2 + (j + r * 0.35) ** 2 <= (r * 1.02) ** 2
          )
            c.dot(x + i, y + j, light);
      const roll = dice(x + y * 3);
      if (spots)
        for (let n = 0; n < 4; n++)
          c.disc(
            x + (roll() - 0.6) * r,
            y + (roll() - 0.6) * r,
            Math.max(Math.round(r * 0.14), 1),
            spots,
          );
    },
  };
  return c;
}
