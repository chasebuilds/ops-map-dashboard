# Ops Map

[![ci](https://github.com/chasebuilds/ops-map-dashboard/actions/workflows/ci.yml/badge.svg)](https://github.com/chasebuilds/ops-map-dashboard/actions/workflows/ci.yml)

A live dispatch dashboard for a local service business. Jobs sit on a real street map of Pikeville, Kentucky, crews drive the roads, and the numbers update when you dispatch a crew or close a job. Plain HTML, CSS and JavaScript, no build step.

**Live demo: https://chasebuilds.github.io/ops-map-dashboard/**

![Ops Map dashboard](docs/preview.png)

## Try it

1. Tap the amber **Running late** pin, then **Dispatch**. The crew drives there along a dashed route and the job turns to **On site**.
2. Press **Mark done**. Today's revenue, jobs done, the on-time gauge and this week's revenue bar all update.
3. Press **Send invoice**. Press it again and it tells you it was already sent.
4. Turn on the **Revenue** layer for a heat map of where the money is, or **Main roads** to light up the main routes.
5. Search "install" or "crew 3" to filter the pins and the job list.

## What a business gets from this

- One screen for the dispatcher: where every crew is, which jobs are late, what is still unbooked.
- The owner's numbers in the same place: revenue today, jobs done, on-time rate, revenue by week.
- Works on a phone. The map comes first, then the selected job, then the lists.

A real version would read jobs from the business's own scheduling tool or spreadsheet and crew positions from their phones or trucks. This demo uses seeded sample data so it looks the same every time.

## How it works

| File | Job |
|---|---|
| `tools/fetch_map.py` | Pulls roads, the river and building outlines for a box around Pikeville from OpenStreetMap once, and saves them pre-projected to `data/map.json` (114 KB). The page never calls an outside map service. |
| `data.js` | Seeded sample data: jobs placed on real building footprints, crews on real roads, weekly revenue, and the summary numbers. Pure functions, tested with `node:test`. |
| `app.js` | Draws the map as SVG, places pins and crews as HTML buttons on top, runs the crew animation, and handles every button. |
| `styles.css` | Frosted glass panels (`backdrop-filter`), one lime accent, and the phone layout. |

Details worth knowing:

- The map frames itself so the jobs land in the open space between the panels, at any window size.
- Crew motion runs only while the map is on screen and the tab is visible. With reduced motion turned on, crews stay put and a dispatched crew arrives right away.
- Every control answers on screen: the button changes, the map changes, or a short message appears.

## Run it locally

```sh
python -m http.server 8811
# open http://localhost:8811
npm test
```

The page loads `data/map.json` with `fetch`, so open it through a local server, not by double-clicking the file.

To rebuild the map for a different town, change `BBOX` in `tools/fetch_map.py` and run `python tools/fetch_map.py`.

## Limits

- Sample data only. No accounts, no saving: a reload resets the day.
- Crews move along one road each and drive a curved line to a job when dispatched. That's a picture of routing, not real routing.
- The tree texture is generated noise, not aerial photos.

## Credits and license

Map data &copy; [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the Open Database License. Code: MIT, Chase Builds.
