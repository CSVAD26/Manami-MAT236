#!/usr/bin/env python3
"""Join listening history, manual places and audio features into one local JSON file."""
from bisect import bisect_right
from collections import defaultdict
import csv
import json
from pathlib import Path
import subprocess

from analyze_spotify_locations import validate_manual

ROOT = Path(__file__).resolve().parents[1]
FEATURES = ('valence', 'energy', 'danceability')


def feature_number(value):
    if value in (None, ''):
        return None
    number = float(value)
    return number if 0 <= number <= 1 else None


def build_data(records, locations, features):
    places = sorted(locations, key=lambda place: place['start_date'])
    starts = [place['start_date'] for place in places]
    for i, place in enumerate(places):
        if not place['start_date']:
            raise ValueError('Location periods need a start date')
        if i and (not places[i-1]['end_date_exclusive'] or
                  places[i-1]['end_date_exclusive'] > place['start_date']):
            raise ValueError('Location periods overlap')
    tracks, track_lookup, listening = [], {}, defaultdict(lambda: [0, 0])
    daily = defaultdict(lambda: [0, 0])
    total_records = total_ms = unknown_place_ms = missing_id_records = 0
    complete_features_ms = 0
    for record in records:
        timestamp = record['timestamp_utc']
        day, month = timestamp[:10], timestamp[:7]
        position = bisect_right(starts, day) - 1
        place = places[position] if position >= 0 else None
        if place and place['end_date_exclusive'] and day >= place['end_date_exclusive']:
            place = None
        period_id = place['period_id'] if place else None
        spotify_id = record.get('spotify_track_id')
        # No ID: retain supplied metadata, without claiming a unique recording match.
        track_key = spotify_id or (record.get('artist'), record.get('track'), record['media_type'])
        if track_key not in track_lookup:
            source = features.get(spotify_id, {}) if spotify_id else {}
            values = {key: feature_number(source.get(key)) for key in FEATURES}
            track_lookup[track_key] = len(tracks)
            tracks.append(dict(spotify_track_id=spotify_id, artist=record.get('artist'),
                track=record.get('track'), media_type=record['media_type'], **values,
                features_missing=any(value is None for value in values.values()),
                feature_status=source.get('feature_status', 'not_requested' if spotify_id else 'no_track_id'),
                feature_source=source.get('provider') or None,
                feature_source_url=source.get('source_url') or None,
                feature_retrieved_at=source.get('retrieved_at_utc') or None))
        track_index = track_lookup[track_key]
        key = (month, period_id, record['connection_country'], track_index)
        listening[key][0] += 1
        listening[key][1] += record['ms_played']
        daily_key = (day, period_id, record['connection_country'], track_index)
        daily[daily_key][0] += 1
        daily[daily_key][1] += record['ms_played']
        total_records += 1
        total_ms += record['ms_played']
        if not place:
            unknown_place_ms += record['ms_played']
        if not spotify_id:
            missing_id_records += 1
        elif not tracks[track_index]['features_missing']:
            complete_features_ms += record['ms_played']
    rows = [dict(month=month, period_id=period, connection_country=country,
                 track_index=track, record_count=counts[0], listening_ms=counts[1])
            for (month, period, country, track), counts in sorted(
                listening.items(), key=lambda item: (item[0][0], item[0][1] or '', item[0][2], item[0][3]))]
    daily_rows = [dict(date=day, period_id=period, connection_country=country,
                       track_index=track, record_count=counts[0], listening_ms=counts[1])
                  for (day, period, country, track), counts in sorted(
                      daily.items(), key=lambda item: (item[0][0], item[0][1] or '', item[0][2], item[0][3]))]
    return dict(version=2, time_basis='UTC date of Spotify timestamp; end date exclusive',
        sources=dict(history='Spotify Extended Streaming History', places='manual locations.csv',
                     features='ReccoBeats; exact Spotify ID match'),
        locations=[dict(place, location_type='travel' if place['country'] == 'Europe' else 'manual_place')
                   for place in places],
        tracks=tracks, listening=rows, daily_listening=daily_rows,
        summary=dict(record_count=total_records, listening_ms=total_ms,
            aggregated_rows=len(rows), daily_aggregated_rows=len(daily_rows), spotify_unique_tracks=sum(bool(t['spotify_track_id']) for t in tracks),
            records_without_track_id=missing_id_records, location_unassigned_ms=unknown_place_ms,
            complete_features_listening_ms=complete_features_ms))


def main():
    locations, warnings = validate_manual(ROOT / 'data/manual/locations.csv')
    if warnings:
        raise ValueError('; '.join(warnings))
    with (ROOT / 'data/reccobeats/processed/audio_features.csv').open(encoding='utf-8', newline='') as f:
        features = {row['spotify_track_id']: row for row in csv.DictReader(f)}
    with (ROOT / 'data/spotify/processed/listening_records.jsonl').open(encoding='utf-8') as f:
        data = build_data((json.loads(line) for line in f), locations, features)
    # Reuse the approved JavaScript map, instead of maintaining a Python copy of its formula.
    colorize = """
import fs from 'node:fs';
import { colorForTrack, COLOR_MAP_VERSION } from './visualization/color-map.mjs';
const data = JSON.parse(fs.readFileSync(0, 'utf8'));
data.color_map_version = COLOR_MAP_VERSION;
for (const track of data.tracks) {
  const color = colorForTrack(track);
  track.color = color.hex;
  track.color_missing = color.missingFeatures;
}
process.stdout.write(JSON.stringify(data));
"""
    result = subprocess.run(['node', '--input-type=module', '-e', colorize],
        cwd=ROOT, input=json.dumps(data, ensure_ascii=False), text=True, capture_output=True, check=True)
    output = ROOT / 'data/visualization'
    output.mkdir(parents=True, exist_ok=True)
    (output / 'listening.json').write_text(result.stdout + '\n', encoding='utf-8')
    (output / 'summary.json').write_text(json.dumps(data['summary'], indent=2) + '\n', encoding='utf-8')
    print(f"Built {data['summary']['aggregated_rows']:,} monthly rows from {data['summary']['record_count']:,} records.")
    print('Output: data/visualization/listening.json')


if __name__ == '__main__':
    main()
