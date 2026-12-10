// Camera: a world point at the screen centre and a scale in screen px per km.
export class Camera {
  constructor(worldW, worldH) {
    this.worldW = worldW; this.worldH = worldH;
    this.x = worldW / 2; this.y = worldH / 2; this.scale = 0.25;
    this.vw = 1; this.vh = 1; this.minScale = 0.05; this.maxScale = 6;
  }
  resize(w, h) { this.vw = w; this.vh = h; }
  fit(box, pad = 40, top = 40) {
    const [x0, y0, x1, y1] = box;
    const bottom = 74;
    const s = Math.min((this.vw - 2 * pad) / (x1 - x0), (this.vh - top - bottom) / (y1 - y0));
    this.scale = s; this.minScale = s * 0.6;
    this.x = (x0 + x1) / 2; this.y = (y0 + y1) / 2 - (top - bottom) / 2 / s;
  }
  toScreen(x, y) { return [(x - this.x) * this.scale + this.vw / 2, (y - this.y) * this.scale + this.vh / 2]; }
  toWorld(sx, sy) { return [(sx - this.vw / 2) / this.scale + this.x, (sy - this.vh / 2) / this.scale + this.y]; }
  pan(dx, dy) { this.x -= dx / this.scale; this.y -= dy / this.scale; this.clamp(); }
  zoomAt(factor, sx, sy) {
    const [wx, wy] = this.toWorld(sx, sy);
    this.scale = Math.max(this.minScale, Math.min(this.maxScale, this.scale * factor));
    this.x = wx - (sx - this.vw / 2) / this.scale;
    this.y = wy - (sy - this.vh / 2) / this.scale;
    this.clamp();
  }
  clamp() {
    this.x = Math.max(0, Math.min(this.worldW, this.x));
    this.y = Math.max(0, Math.min(this.worldH, this.y));
  }
  // visible world rectangle
  view(margin = 0) {
    const [x0, y0] = this.toWorld(-margin, -margin), [x1, y1] = this.toWorld(this.vw + margin, this.vh + margin);
    return [x0, y0, x1, y1];
  }
}
