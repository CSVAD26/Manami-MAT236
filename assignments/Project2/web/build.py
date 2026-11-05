"""Copy only display assets into dist; raw exports and .env are outside this site."""
from pathlib import Path
import shutil
import csv
import json
import math

ROOT = Path(__file__).resolve().parent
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

out = ROOT / 'dist'
out.mkdir(exist_ok=True)
for name in ['index.html', 'style.css', 'app.js', 'music-insights.mjs', 'daily-cloud.mjs', 'hand-controls.mjs', 'vr-panel.mjs', 'spotify-player.mjs', 'surround-map.mjs', 'world-texture.mjs']:
    shutil.copy2(ROOT / name, out / name)
for name in ['assets', 'vendor', 'data']:
    shutil.copytree(ROOT / name, out / name, dirs_exist_ok=True)
print('Built dist/')
