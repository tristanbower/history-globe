# Data contract: History of the Globe

Files are ES modules: `export default [ ... ];`. Plain data only, no imports. Years are integers: negative = BCE (`-27` = 27 BCE), positive = AD. No year 0. Range -3500..2026.

Territory is NOT polygons. It is lists of province ids from `data/provinces.js` (READ IT FIRST). `"@group"` expands a group or super-group (`"@italy"`, `"@anatolia"`, `"@usa_lower48"`). Only ids/groups that exist there are valid. Provinces are coarse; pick the best approximations.

## Empire (`data/empires/<file>.js`)
```js
{
  id: "roman_empire",            // snake_case, globally unique
  name: "Roman Empire",
  color: "#b3202c",              // faction color: rich, saturated-medium, readable on dark; distinct from neighbours of the same era
  kind: "empire",                // empire|kingdom|republic|city-states|caliphate|khanate|dynasty|confederation|colonial empire|nation-state|...
  region: "Mediterranean",
  start: -27, end: 476,          // end: 2026 if it still exists
  capitals: [{ name:"Rome", lon:12.5, lat:41.9, from:-27, to:330 }],   // real coordinates
  territory: [                   // chronological keyframes; first MUST be `set` at y === start
    { y:-27, set:["@italy","@greece","carthage"] },
    { y:43,  add:["wessex","london"] },
    { y:275, drop:["transylvania"] },
    { y:395, set:["@italy"] }    // `set` replaces everything
  ],                             // an entry may combine add+drop. Territory vanishes automatically at `end`.
  population: "c. 50-70 million (2nd century AD, estimates vary)",
  languages: "Latin, Greek",
  religion: "Roman polytheism; Christianity from the 4th century",
  peoples: ["Romans","Greeks"],  // ethnicities inside it
  rulers: [{ name:"Augustus", from:-27, to:14, note:"First emperor" }],   // 3-10 most important, chronological
  figures: [{ name:"Virgil", role:"Poet", note:"Wrote the Aeneid" }],     // 2-5 non-ruler people
  tagline: "What if a city... was everywhere?",   // one punchy witty line, deadpan "history of the entire world, i guess" energy; ORIGINAL wording
  summary: "2-3 sentences, accurate and vivid.",
  rise: "One sentence: why it rose.", fall: "One sentence: why it fell / changed.", legacy: "One sentence.",
  timeline: [{ y:-27, t:"Octavian becomes Augustus", d:"optional one-sentence detail" }],   // 5-9 entries
  hooks: ["2-3 story hooks: a specific human drama/twist a video or tour could be built on"]
}
```
Overlap rule: if two empires claim a province in the same year, the one that acquired it MOST RECENTLY is drawn, so `drop` land when it is lost or a ghost claim will resurface later. Use 3-10 keyframes for major empires so the map visibly breathes; 1-3 for small ones.

## People (`data/peoples.js`)
```js
{ id:"celts", name:"Celts", color:"#...", family:"Indo-European > Celtic", start:-1200, end:2026,
  territory:[ ...same keyframes: approximate homeland/settlement range... ],
  population:"...", languages:"...", religion:"...", homeland:"...", today:"who/where today (or 'absorbed into ...')",
  summary:"...", tagline:"...", empires:["ids of related empires, best effort"],
  figures:[{name,role,note}], timeline:[{y,t,d}], hooks:["..."] }
```
## Event (`data/events/<file>.js`)
```js
{ y:-490, end:null, title:"Battle of Marathon", lon:23.97, lat:38.12, type:"battle",
  imp:2,                 // 3 = everyone knows it / world-changing, 2 = major, 1 = colour. Aim ~20% / 45% / 35%
  text:"One or two accurate sentences.",
  cap:"Short witty deadpan narrator caption, max ~90 chars, original wording",
  who:["athens"] }       // related empire ids, best effort, optional
```
`type`: battle | founding | fall | invention | religion | disaster | discovery | culture | trade | politics

## Honesty
General historical knowledge only. Ranges and "c." rather than false precision; mark legendary/disputed things as such. Never invent people, quotes or numbers. Humour must never mock victims: atrocities (slavery, genocide, conquest) get sober captions/taglines.

## Validate
`node tools/validate.mjs data/empires/yourfile.js` (or an events/peoples file). Must print 0 errors.
