// Number formatting. Indian conventions (lakh / crore) are used for rupee amounts.
export function compact(n) {
  if (n == null || Number.isNaN(n)) return "—";
  const a = Math.abs(n);
  if (a >= 1e9) return (n / 1e9).toFixed(a >= 1e10 ? 0 : 1) + "B";
  if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace(/\.?0+$/, "") + "M";
  if (a >= 1e3) return Math.round(n / 1e3) + "K";
  return String(Math.round(n));
}
export const int = (n) => (n == null ? "—" : Math.round(n).toLocaleString("en-IN"));
export function inr(n) { // per-capita style amounts
  if (n == null) return "—";
  if (n >= 1e5) return "₹" + (n / 1e5).toFixed(2) + " lakh";
  return "₹" + Math.round(n).toLocaleString("en-IN");
}
export function inrBig(n) { // large aggregates in ₹ lakh crore (1 lakh crore = 1e12)
  if (n == null) return "—";
  if (n >= 1e12) return "₹" + (n / 1e12).toFixed(2) + " lakh cr";
  return "₹" + Math.round(n / 1e7).toLocaleString("en-IN") + " cr";
}
export const pct = (n) => (n == null ? "—" : n.toFixed(1) + "%");
export function fmt(kind, v) {
  switch (kind) {
    case "inr": return inr(v);
    case "inr_big": return inrBig(v);
    case "pct": return pct(v);
    case "int": return int(v);
    default: return v == null ? "—" : String(v);
  }
}
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
