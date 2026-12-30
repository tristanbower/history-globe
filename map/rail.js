import { yearToT } from "../js/timeline-core.js";
import { windowSize } from "./core.js";
import { size } from "./world.js";

export function rail(canvas, year, events) {
  const { w,h,c } = size(canvas);
  const x = y => 8 + yearToT(y)*(w-16);
  const base = h - 26;
  c.fillStyle = "#51606a";
  c.fillRect(8,base,w-16,2);
  c.fillStyle = "#e5ba77";
  c.fillRect(8,base,x(year)-8,2);
  const bins = new Uint16Array(Math.ceil(w/4));
  for (const e of events) bins[Math.floor(x(e.y)/4)]++;
  const peak = Math.max(1,...bins);
  for (let i=0;i<bins.length;i++) {
    c.fillStyle = i*4 < x(year) ? "#c09b61" : "#687d88";
    const height = Math.sqrt(bins[i]/peak)*(base-10);
    c.fillRect(4*i,base-3-height,2,height);
  }
  c.font = "14px Alegreya, Georgia";
  c.fillStyle = "#b0bdbe";
  let end = -1;
  for (const y of [-3500,-2000,-1000,-500,1,500,1000,1500,1800,1900,2026]) {
    const text = y < 0 ? -y + " BCE" : y === 1 ? "1 CE" : String(y);
    const len = c.measureText(text).width;
    const left = Math.min(w-len,Math.max(0,x(y)-len/2));
    if (left<end || (y!==2026 && left+len>w-45)) continue;
    c.fillText(text,left,h-5);
    end = left+len+12;
  }
  const radius = windowSize*(w-16);
  c.fillStyle = "#ecc77c44";
  c.fillRect(x(year)-radius,4,radius*2,base-4);
  c.fillStyle = "#ffd58d";
  c.fillRect(x(year)-1,4,2,base);
  c.beginPath();
  c.arc(x(year),base,6,0,Math.PI*2);
  c.fill();
}
