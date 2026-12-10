// City banners, drawn every frame on top of the cached map. Returns hit rectangles for clicks.
import { compact } from "./format.js";

export function drawBanners(ctx, cities, cam, opts) {
  const hits = [];
  const placed = [];
  const s = cam.scale;
  const maxN = s < 0.22 ? 14 : s < 0.35 ? 22 : s < 0.6 ? 32 : 40;
  const fontPx = 11;
  ctx.textBaseline = "middle";
  const list = cities.slice(0, maxN);
  for (const c of list) {
    const [x, y] = cam.toScreen(c.x, c.y);
    if (x < -150 || y < -40 || x > cam.vw + 150 || y > cam.vh + 40) continue;
    ctx.font = `700 ${fontPx}px Georgia, 'Times New Roman', serif`;
    const name = c.name.toUpperCase();
    const nameW = ctx.measureText(name).width * 1.04 + (c.capital ? 14 : 0);
    ctx.font = `700 10px ui-sans-serif, system-ui, sans-serif`;
    const pop = compact(c.pop);
    const popW = ctx.measureText(pop).width + 12;
    const h = 18, wTot = popW + nameW + 18;
    const bx = Math.round(x - wTot / 2), by = Math.round(y - h - 7);
    const rect = [bx - 2, by - 2, bx + wTot + 2, by + h + 2];
    if (placed.some((r) => !(rect[2] < r[0] || rect[0] > r[2] || rect[3] < r[1] || rect[1] > r[3]))) continue;
    placed.push(rect);
    // stem + dot
    ctx.strokeStyle = "rgba(20,14,8,0.9)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, by + h); ctx.lineTo(x, y); ctx.stroke();
    ctx.fillStyle = c.capital ? "#ffd75e" : "#f4e7c4"; ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#1a120a"; ctx.lineWidth = 1; ctx.stroke();
    // body
    const sel = opts.selectedCity === c.id;
    ctx.fillStyle = "rgba(14,20,28,0.94)";
    roundRect(ctx, bx, by, wTot, h, 5); ctx.fill();
    ctx.strokeStyle = sel ? "#ffe9a0" : "#b8954f"; ctx.lineWidth = sel ? 2 : 1.2; ctx.stroke();
    // population pill in the state's accent colour
    ctx.fillStyle = opts.stateColor[c.state] || "#777";
    roundRect(ctx, bx + 2.5, by + 2.5, popW, h - 5, 4); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.textAlign = "center";
    ctx.font = `700 10px ui-sans-serif, system-ui, sans-serif`;
    ctx.fillText(pop, bx + 2.5 + popW / 2, by + h / 2 + 0.5);
    // name
    ctx.textAlign = "left"; ctx.font = `700 ${fontPx}px Georgia, 'Times New Roman', serif`;
    let tx = bx + popW + 9;
    if (c.capital) { ctx.fillStyle = "#ffd75e"; ctx.fillText("★", tx, by + h / 2 + 0.5); tx += 14; }
    ctx.fillStyle = "#f4e7c4"; ctx.fillText(name, tx, by + h / 2 + 1);
    hits.push({ rect, city: c });
  }
  return hits;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
