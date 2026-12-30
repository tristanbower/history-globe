import { taper } from "./core.js";

async function pixels(url, width) {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = width / 2;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false; // never interpolate encoded province IDs
  ctx.drawImage(image, 0, 0, width, width / 2);
  const data = ctx.getImageData(0, 0, width, width / 2).data;
  canvas.width = 1;
  return data;
}

// Reproject the source raster once. Subsequent frames only shade land when
// ownership or highlights change. Panning and zooming reuse the painted bitmap.
export async function terrain() {
  const w = innerWidth < 750 ? 1536 : 2560, h = w / 2;
  const [ids, earth] = await Promise.all(["provinces.png", "earth-day.jpg"].map(s => pixels("../assets/" + s, w)));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const frame = ctx.createImageData(w, h);
  const land = new Uint16Array(w * h), shade = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const f = taper(90 - (y + .5) * 180 / h);
    for (let x = 0; x < w; x++) {
      const sx = Math.floor(w / 2 + (x + .5 - w / 2) / f);
      if (sx < 0 || sx >= w) continue;
      const i = y * w + x, j = (y * w + sx) * 4;
      if (ids[j + 2] < 100) continue;
      land[i] = ids[j] + 256 * ids[j + 1];
      shade[i] = Math.min(225, 125 + .33 * earth[j] + .22 * earth[j + 1]);
    }
  }
  let previous = "", last;
  function paint(owners, list, selection, borders) {
    const key = [selection, borders, ...owners].join();
    if (key === previous && list === last) return canvas;
    previous = key;
    last = list;
    const palette = [0xb4a88e, ...list.map(o => parseInt(o.color.slice(1), 16))];
    const data = frame.data;
    for (let i = 0; i < land.length; i++) {
      const p = land[i];
      if (!p) continue;
      const owner = owners[p], c = palette[owner];
      const a = land[i-1], b = land[i-w];
      const coast = !a || !b;
      const edge = owners[a] !== owner || owners[b] !== owner;
      const highlight = selection && selection === owner;
      const k = shade[i] / 180 * (highlight ? 1.25 : selection ? .6 : 1) *
        (coast ? 1.3 : edge ? .56 : borders && (p !== a || p !== b) ? .58 : 1);
      data[4*i] = (c >> 16) * k;
      data[4*i+1] = (c >> 8 & 255) * k;
      data[4*i+2] = (c & 255) * k;
      data[4*i+3] = 255;
    }
    ctx.putImageData(frame, 0, 0);
    return canvas;
  }
  function pick(x, y) {
    if (x < 0 || x >= 360 || y < 0 || y >= 180) return 0;
    return land[Math.floor(y * w / 360) * w + Math.floor(x * w / 360)];
  }
  return { paint, pick };
}
