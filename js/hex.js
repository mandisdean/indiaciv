// Pointy-top hex grid, "odd-r" offset layout (odd rows shifted right by half a hex). World units are km.
export const DIRS_EVEN = [[1, 0], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1]]; // E, SE, SW, W, NW, NE
export const DIRS_ODD = [[1, 0], [1, 1], [0, 1], [-1, 0], [0, -1], [1, -1]];
// corners: 0 top, 1 upper-right, 2 lower-right, 3 bottom, 4 lower-left, 5 upper-left
export const EDGE_CORNERS = [[1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [0, 1]]; // shared edge for each direction

export function makeGrid({ radius, cols, rows }) {
  const R = radius, W = Math.sqrt(3) * R, H = 1.5 * R;
  const size = cols * rows;
  const cx = new Float32Array(size), cy = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const c = i % cols, r = (i / cols) | 0;
    cx[i] = c * W + W / 2 + (r & 1) * W / 2;
    cy[i] = r * H + R;
  }
  const corner = [];
  for (let k = 0; k < 6; k++) {
    const a = (Math.PI / 180) * (60 * k - 90);
    corner.push([R * Math.cos(a), R * Math.sin(a)]);
  }
  function neighbour(i, d) {
    const c = i % cols, r = (i / cols) | 0;
    const [dc, dr] = (r & 1 ? DIRS_ODD : DIRS_EVEN)[d];
    const nc = c + dc, nr = r + dr;
    if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) return -1;
    return nr * cols + nc;
  }
  function cellAt(x, y) {
    const px = x - W / 2, py = y - R;
    const q = ((Math.sqrt(3) / 3) * px - (1 / 3) * py) / R;
    const rr = ((2 / 3) * py) / R;
    // cube rounding
    let xq = q, zq = rr, yq = -xq - zq;
    let rx = Math.round(xq), ry = Math.round(yq), rz = Math.round(zq);
    const dx = Math.abs(rx - xq), dy = Math.abs(ry - yq), dz = Math.abs(rz - zq);
    if (dx > dy && dx > dz) rx = -ry - rz; else if (dy <= dz) rz = -rx - ry;
    const row = rz, col = rx + (rz - (rz & 1)) / 2;
    if (col < 0 || row < 0 || col >= cols || row >= rows) return -1;
    return row * cols + col;
  }
  return { R, W, H, cols, rows, size, cx, cy, corner, neighbour, cellAt };
}

// Small deterministic hash -> [0,1) for per-hex texture variation.
export function hash01(i, salt = 0) {
  let h = (i * 374761393 + salt * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
