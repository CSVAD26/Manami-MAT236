"""Copy only display assets into dist; raw exports and .env are outside this site."""
from pathlib import Path
import shutil
import csv
import json
import math
import hashlib
import re

ROOT = Path(__file__).resolve().parent
(ROOT / 'data').mkdir(exist_ok=True)
# Only this editable playback setting is exported, not the rest of data/manual.
settings = {}
with (ROOT.parent / 'data/manual/spotify_playback.csv').open(newline='', encoding='utf-8-sig') as file:
    for row in csv.DictReader(file):
        year = row['year'].strip()
        seconds = float(row['start_seconds'])
        if len(year) != 4 or not year.isdigit() or year in settings:
            raise ValueError(f'Invalid or duplicate playback year: {year}')
        if not math.isfinite(seconds) or seconds < 0:
            raise ValueError(f'{year}: start_seconds must be a nonnegative number')
        track_id = row['spotify_track_id'].strip()
        if len(track_id) != 22 or not track_id.isascii() or not track_id.isalnum():
            raise ValueError(f'{year}: invalid Spotify track ID')
        settings[year] = {'spotify_track_id': track_id, 'start_seconds': seconds}
# Keep consecutive years of the same song on one playback offset.
# The player then keeps the existing track running instead of loading it again.
for year in sorted(settings):
    previous = settings.get(str(int(year) - 1))
    if previous and previous['spotify_track_id'] == settings[year]['spotify_track_id']:
        settings[year]['start_seconds'] = previous['start_seconds']
(ROOT / 'data/spotify_playback.json').write_text(json.dumps(settings, indent=2) + '\n')

# Public coordinates are supplied locally, without embedding a personal city list in code.
points = {}
with (ROOT.parent / 'data/manual/city_coordinates.csv').open(newline='', encoding='utf-8-sig') as file:
    for row in csv.DictReader(file):
        city = row['city'].strip()
        lat, lon = float(row['latitude']), float(row['longitude'])
        if not city or city in points or not (-90 <= lat <= 90 and -180 <= lon <= 180):
            raise ValueError('Invalid or duplicate city coordinates')
        points[city] = [lat, lon]
(ROOT / 'data/city_points.json').write_text(json.dumps(points) + '\n')

# Start clean so removed source files never linger in the served site.
out = ROOT / 'dist'
if out.exists():
    shutil.rmtree(out)
out.mkdir()

for name in ['index.html', 'style.css', 'app.js', 'top-songs.mjs', 'daily-cloud.mjs',
             'spotify-player.mjs', 'world-texture.mjs', 'song-data.mjs', 'map-canvas.mjs',
             'color-map.mjs', 'color-legend.mjs', 'startup.mjs']:
    shutil.copy2(ROOT / name, out / name)
for name in ['vendor', 'xr', 'p5']:
    shutil.copytree(ROOT / name, out / name,
                    ignore=shutil.ignore_patterns('__pycache__', '.DS_Store'))
(out / 'assets').mkdir()
shutil.copy2(ROOT / 'assets/land.geojson', out / 'assets/land.geojson')
(out / 'data').mkdir()
for name in ['listening.json', 'spotify_playback.json', 'city_points.json']:
    shutil.copy2(ROOT / 'data' / name, out / 'data' / name)

# Give the entire module graph one version, including the import map and vendor
# imports. A new app must never link against an older cached module on Quest.
modules = sorted([*out.rglob('*.js'), *out.rglob('*.mjs')])
version = hashlib.sha256(b''.join(path.read_bytes() for path in modules)).hexdigest()[:12]
for path in modules:
    source = path.read_text()
    source = re.sub(r'''(\bfrom\s*|\bimport\s*(?:\(\s*)?)(['"])(\.{1,2}/[^'"?]+\.(?:mjs|js))\2''',
                    lambda match: f'{match[1]}{match[2]}{match[3]}?v={version}{match[2]}', source)
    path.write_text(source)
for path in out.rglob('*.html'):
    source = re.sub(r'''(['"])([^'"?]+\.(?:mjs|js|css))\1''',
                    lambda match: f'{match[1]}{match[2]}?v={version}{match[1]}', path.read_text())
    path.write_text(source)
print('Built dist/')
