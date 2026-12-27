# How to help edit

You can do all of this in the browser. Nothing to install.

## Make a change

1. Sign in to GitHub and open the file you want to change (see the table below).
2. Press the **pencil icon** at the top right of the file. If GitHub offers to fork the repository, say yes.
3. Make your edit, then press **Commit changes…**, describe it in a few words, and choose **Create a new branch and start a pull request** (or **Propose changes**).
4. Press **Create pull request**.

Two things then happen on the pull request page:

- **Check data** runs. A green tick means the data is well formed. A red cross usually means a missing comma or quote; press **Details** to see which file and word it tripped on.
- **Vercel** posts a link to a preview of the whole site with your change in it. Tristan may have to approve this first.

Nothing goes live until Tristan merges the pull request. You cannot break the site by trying something.

## Where things are

| To change | Open |
| --- | --- |
| Battles, inventions, disasters and other events | `data/events/ancient.js` (to AD 500), `medieval.js` (501 to 1491), `modern.js` (1492 on) |
| An empire or country: rulers, summary, tagline, dates, borders | the matching region in `data/empires/` |
| Peoples and language groups | `data/peoples.js` |
| Guided tours in Stories | `data/extras/tours.js` |
| Era names and captions | `data/extras/eras.js` |

Not sure which file? Search the repository for the empire or event name.

## Add an event

Copy an existing line, paste it where it belongs by year, and change the details:

```js
{ y:537, title:"Hagia Sophia Completed", lon:28.98, lat:41.0086, type:"culture", imp:3, text:"Justinian's great church opens after under six years of work.", cap:"Under six years to build. The dome appears to be held up by windows.", who:["byzantine"] },
```

- `y` is the year. BCE years are negative, so 44 BCE is `-44`.
- `lon` and `lat` are the map position. In Google Maps, right-click the place and the two numbers shown are **lat first, then lon**.
- `type` is one of battle, founding, fall, invention, religion, disaster, discovery, culture, trade, politics.
- `imp` is importance: 3 world-changing, 2 major, 1 colour.
- `cap` is the short caption. Jokes are welcome, except about atrocities.
- Keep the quotes, and the comma at the end of the line.

Border edits are fiddlier. The full format is in [docs/DATA_SCHEMA.md](docs/DATA_SCHEMA.md).

## Facts

Use "c." and ranges when historians disagree, and say so when something is legendary. Never invent people, quotes or numbers.

## Not comfortable editing files?

Press **Report** on the [live site](https://history-of-the-globe.vercel.app) and say what is wrong or missing. You do not need an account, and it helps just as much.
