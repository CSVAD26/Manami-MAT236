# Project2 — Listening across places

A personal music data portrait. The repository contains implementation code;
listening history, residence dates, account exports and generated datasets stay local.

## Data preprocessing

Python 3.10+ and Node.js are required. Run commands from this directory.

1. Place Spotify Extended Streaming History JSON files in `data/spotify/raw/`.
2. Optionally place an Instagram JSON export in `data/instagram/raw/`.
3. Run the country analysis and track catalog scripts:

```sh
python3 scripts/analyze_spotify_locations.py
python3 scripts/prepare_track_catalog.py
```

The Spotify pipeline merges records, removes exact duplicates and sorts timestamps
in UTC. It retains an allowlist of fields, excluding IP addresses and device IDs.
Monthly country totals and candidate country transitions are written under
`data/spotify/processed/`; review reports are written under `docs/spotify/`.
Daily country dominance requires at least 60% of listening time. Sustained periods
require 28 days, 10 dominant days, three listening hours and 75% country share.
These are review heuristics, not confirmed residence changes or city estimates.

Edit `data/manual/locations.csv` yourself:

```text
period_id,start_date,end_date_exclusive,country,city
```

The start date is inclusive and the end date exclusive. Split or add periods as
needed; keep IDs unique and avoid overlapping periods. Leave unknown cities blank.
`Europe` can represent travel rather than a country. Existing manual edits are not
overwritten by the analysis. Dates use UTC when joined to listening records.

Optional Instagram evidence extraction:

```sh
python3 scripts/analyze_instagram_locations.py
```

This extracts timestamped location labels from `profile_activity.json` and compares
them with the manual periods. It never confirms residence automatically, geolocates
raw IPs or changes the manual CSV. Missing and conflicting evidence remain uncertain.

### Audio features

Spotify's Audio Features endpoint is deprecated and access depends on the app.
An optional authorized probe reads `SPOTIFY_ACCESS_TOKEN`, or `SPOTIFY_CLIENT_ID`
and `SPOTIFY_CLIENT_SECRET`, from the environment or a local `.env`:

```sh
python3 scripts/test_spotify_features.py --limit 3
```

It stops on a non-200 response. Do not put credentials in source files.
ReccoBeats provides the alternative feature source used by the pipeline:

```sh
python3 scripts/fetch_reccobeats_features.py --top 10
# Optional larger run, subject to the service's current limits and terms:
python3 scripts/fetch_reccobeats_features.py --all --batch-size 40 --interval 1.5
python3 scripts/build_visualization_data.py
```

Requests prioritize rank 1 across years, then rank 2, and so on. Results are cached
per Spotify ID, with bounded retries and `Retry-After` handling. Matching requires
the returned Spotify URL to match the requested ID. Missing values stay missing;
features are not fabricated. Outputs and cache files remain private.
Check [ReccoBeats documentation](https://reccobeats.com/docs/) and its current terms
before running requests or redistributing feature data.

The join produces `data/visualization/listening.json`, containing separate track,
location, monthly and daily tables, provenance and missing-feature indicators.
Connection country remains separate from manually entered residence.

### Color mapping

`visualization/color-map.mjs` maps valence continuously from blue through purple to
warm colors; energy controls OKLCH lightness. Missing inputs use gray. This is a
design mapping, not a measurement of the listener's feelings. The same function
generates the PNG/SVG color-map previews and the display colors.

References: [Lindborg & Friberg, 2015](https://pmc.ncbi.nlm.nih.gov/articles/PMC4671663/),
[Wilms & Oberfeld, 2018](https://doi.org/10.1007/s00426-017-0880-8),
[OKLab / OKLCH](https://www.w3.org/TR/css-color-4/#ok-lab).

## Privacy and Git

All `data/`, `web/data/`, `docs/`, `.env` files, build output, hosting metadata and
personal screenshots are excluded from Git. Derived country summaries, song
rankings, playback settings and residence CSVs are personal data too.
Reports are generated from local inputs; individual findings do not belong in code
or this README. Tests use synthetic fixtures rather than exported records.

Before committing, review the staged diff and run:

```sh
python3 scripts/check_git_privacy.py
# To inspect a committed tree:
python3 scripts/check_git_privacy.py --ref HEAD
```

The check rejects private paths and checks for known local environment values,
private keys, JWT-like strings and personal home paths without printing them.
It supplements manual review; it cannot prove arbitrary content is anonymous.
Ignored files can still be served by a local web server or copied into a build.
Do not publish a private build or serve the repository root as a public website.

## Web app

The browser app uses Three.js with plain JavaScript and CSS, without npm or a
framework. Vendored Three.js files include their license. The globe background
is rendered from public land geometry; it contains no personal locations.

Create an ignored `data/manual/city_coordinates.csv` with the columns
`city,latitude,longitude`. Supply public city-center coordinates for each city
label used in your local locations CSV; these are schematic positions, not addresses.
Create an ignored `data/manual/spotify_playback.csv` with the columns
`year,spotify_track_id,artist,track,start_seconds`. The playback file controls the
starting offset only when its ID matches the selected year's top song.

Copy or symlink `data/visualization/listening.json` to `web/data/listening.json`.
Then build and serve the display directory locally:

```sh
python3 web/build.py
python3 -m http.server 8000 --directory web/dist --bind 127.0.0.1
```

Open `http://localhost:8000/`. The build exports playback offsets and city
coordinates into ignored `web/data/` files. It does not modify the input CSVs.
The resulting `web/dist/` includes personal data and must remain private.

The UTC timeline advances automatically at 30 days per 3.5 seconds. Dragging the
slider selects a date and temporarily pauses advancement. Mouse/touch controls
rotate and zoom the globe; a city change starts a camera transition. Dot sizes
accumulate listening duration per city and normalized artist/title identity.
Only tracks with at least 30 seconds across mapped history are displayed; this
threshold uses the full dataset, while dot size uses only elapsed listening time.
Daily arrivals are visual effects, not actual travel trajectories. Unknown cities
are not assigned coordinates or drawn at invented locations.

The top-song panel uses full-year listening duration. Its official Spotify embed
attempts to switch tracks when the year changes, using the local playback offsets.
Playback confirmation comes from Spotify events rather than assuming `play()`
succeeded. Browser permissions, preview availability and Spotify behavior can limit
playback; the app does not download or redistribute audio.

```sh
python3 -m unittest discover -s scripts -p 'test_*.py'
node scripts/test_color_map.mjs
node scripts/test_daily_cloud.mjs
node scripts/test_music_insights.mjs
node scripts/test_spotify_player.mjs
```

## WebXR / Quest prototype

The immersive implementation currently uses VR (`immersive-vr`), not AR or
passthrough. The browser globe remains available alongside an experimental inner
sphere: the viewer sits at its center, with the map surrounding them.

- `?view=globe` selects the globe.
- `?view=surround` selects the inner sphere.
- Without an override, desktop uses the globe and entering VR selects surround.

The surround view follows the viewer's position without following head rotation.
City changes reorient the map smoothly. Daily light particles arrive from multiple
rear directions toward a shared point near the city, then settle into cumulative
song clouds. Both views share the data, color mapping and Spotify implementation.
These directions and paths are visual effects, not measured physical movement.

For a local Quest test, enable developer mode and USB debugging, authorize the
computer, and run the server above. Then forward the port:

```sh
adb devices
adb reverse tcp:8000 tcp:8000
```

Open `http://localhost:8000/?view=surround` in Quest Browser and select ENTER VR.
WebXR requires a secure context; the USB-forwarded localhost URL supports local
experiments without publishing the data. Do not use a public tunnel for private data.

Hand input is requested as an optional feature. With hand tracking enabled on the
headset, one pinch rotates; two closed-hand grabs scale. Input is temporarily
suspended during city transitions and panel interaction. No hand poses are saved
or sent. If no hand poses arrive, the automatic scene still runs. The in-VR panel
provides timeline seeking, Spotify play/pause and an exit-to-browser player action.

Known device limitations: hand tracking has not been confirmed in the current
Quest session. Spotify plays in the normal browser but can stop on VR entry or
track changes; the VR controls do not reliably restore it. Unit tests do not verify
headset permissions, audio focus, native media playback or gesture comfort.

```sh
node scripts/test_hand_controls.mjs
node scripts/test_vr_panel.mjs
node scripts/test_surround_map.mjs
```

This branch is organized as preprocessing, browser app, then WebXR prototype.
Older local experiment branches contain unsanitized historical notes; do not push
those branches or use `git push --all`. No remote upload is required for local testing.
