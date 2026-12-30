import { PROVINCES } from "../data/provinces.js";
import { MIN_Y, MAX_Y, yearToT } from "../js/timeline-core.js";

// A gently tapered cylindrical map. Coordinates use a 360 by 180 drawing space.
export const taper = lat => 1 - .27 * (lat / 90) ** 2;
export const project = (lon, lat) => [180 + lon * taper(lat), 90 - lat];
export const invert = (x, y) => [(x - 180) / taper(90 - y), 90 - y];

// Use the same geographic groupings as the seed file, including for peoples
// and cross-continent states. Each region ends just before the next heading.
const starts = {
  britain: "Europe", north_caucasus: "Near East", afghanistan: "Central Asia",
  west_siberia: "North Asia", north_china: "East Asia", pakistan: "South Asia",
  burma: "Southeast Asia", egypt: "Africa", australia: "Oceania",
  alaska: "North America", colombia: "South America"
};
let region;
export const regions = ["", ...PROVINCES.map(p => region = starts[p.group] || region)];
export const windowSize = .006;
export const nearby = (events, year) => events.filter(e => Math.abs(yearToT(e.y) - yearToT(year)) <= windowSize);
export function parseYear(value) {
  const m = /^(-?\d{1,4})\s*(BC[E]?|CE|AD)?$/i.exec(value.trim());
  if (!m) return null;
  const y = /^bc/i.test(m[2]) ? -Math.abs(+m[1]) : +m[1];
  return y && y >= MIN_Y && y <= MAX_Y ? y : null;
}
export function viewLink(flat, year, mode, id) {
  const h = new URLSearchParams({ y: year });
  if (mode === "peo") h.set("m", mode);
  if (id) h.set("e", id);
  return (flat ? "/map/" : "/?nointro") + "#" + h;
}
