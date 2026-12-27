# Shipwrecks Under New England

[![The sea drains off a 3D chart of New England, wrecks appear on the floor, and the Andrea Doria stands on end above the water](docs/drain.webp)](https://quentin-drucker.github.io/shipwrecks-under-new-england/)

Drain the ocean and see what's there. The real sea floor from New Jersey to Maine, pressed into a paper chart with a slab of sea on top. Let the water out and more than 1,500 charted wrecks come up, along with canyons, banks and land you could once have walked across. Then visit 24 named ships at true scale.

**[Open it](https://quentin-drucker.github.io/shipwrecks-under-new-england/)** · **[Watch the trailer](https://quentin-drucker.github.io/shipwrecks-under-new-england/trailer.mp4)** (20 seconds, with sound)

## What you can do

- **Drain the sea**, or drag the scale to any depth. Each named ship rings a bell as it surfaces, and deeper ships ring lower.
- **Watch the map change.** Nantucket joins the mainland, then Block Island, then Georges Bank, a hundred miles out.
- **Visit a ship.** Each one lies on its own patch of surveyed sea floor, with a diver for scale. See it on the bottom, afloat, or stood on end: the *Andrea Doria* is almost three times longer than her water is deep.
- **Click a small wreck** for its depth and position.
- **Switch to night** and the lighthouses come on. Settings also has units, relief height, draining speed and sound.

## Controls

| | Move | Turn and tilt | Zoom | Sea level |
|---|---|---|---|---|
| Mouse | Left-drag | Right-drag | Scroll | Drag the scale |
| Touch | One finger | Two fingers | Pinch | Drag the scale |
| Keyboard | | | | Up and down arrows; Space drains or fills |

Left and right arrows go from ship to ship, and Esc returns to the map.

## What is real, and what is drawn

- **Sea floor:** NOAA's elevation mosaic (`DEM_all`), sampled every 15 arc-seconds for the map and about every 12 meters around each named ship. Heights on the map are exaggerated, and deep water is squeezed so that a 40 m wreck and a 4,000 m canyon both show. Close-ups are not exaggerated.
- **Small wrecks:** every wreck point on NOAA's electronic charts here, with the same wreck on different charts merged when the points are within 200 m.
- **Land bridges:** computed as the path from Boston whose lowest point is highest. The grid is coarse, so treat the depths as rough. It is today's sea floor; the Ice Age coast also had ice on it.
- **Named ships:** dates, sizes, depths and losses come from published records. Where sources disagree the page says so or gives the usual figure. The models are drawings from recorded length, beam and type, and the damage is illustrative.
- **Positions that are not public stay that way.** The *Portland*, the *Palmer* and *Crary*, and *U-550* are placed on nearby sea floor of the right depth, and their cards say so. Several others are placed roughly, and are marked too.

Not for navigation or diving. Many of these wrecks are graves.

## How it works

- `tools/build_data.py` downloads the NOAA data and packs it: 2.2 million depths in 2 MB.
- `src/sea.js` has the math for depth, scale and unpacking. The tests check it, and check every ship's reported depth against the survey grid.
- `src/chart.js` draws the map, `src/site.js` a single wreck, and `src/ships.js` builds each ship from its dimensions.
- `src/sound.js` synthesizes every sound.

```
npm install
npm run dev
npm test
python tools/build_data.py   # only to rebuild the data; needs numpy and Pillow
```

## Sources

[NOAA NCEI elevation data](https://www.ncei.noaa.gov/products/coastal-elevation-models), [NOAA ENC Direct](https://encdirect.noaa.gov/), [Stellwagen Bank National Marine Sanctuary](https://stellwagen.noaa.gov/maritime/portland.html), [Massachusetts Board of Underwater Archaeological Resources](https://www.mass.gov/orgs/board-of-underwater-archaeological-resources), [Hunting New England Shipwrecks](https://wreckhunter.net/), and Wikipedia's articles on the individual ships.
