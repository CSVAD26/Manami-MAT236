#!/usr/bin/env python3
"""Build a local Spotify track catalog for later authorized audio-feature matching."""
import argparse
from collections import Counter
import csv
from datetime import datetime
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
FIELDS = ['spotify_track_id', 'artist', 'track', 'record_count', 'listening_ms',
          'first_listened_utc', 'last_listened_utc', 'metadata_variant_count']


def catalog(records):
    tracks = {}
    audit = Counter()
    for row in records:
        audit['input_records'] += 1
        track_id = row.get('spotify_track_id')
        if not isinstance(track_id, str) or not re.fullmatch('[A-Za-z0-9]{22}', track_id):
            audit['records_without_valid_track_id'] += 1
            audit['excluded_listening_ms'] += row['ms_played']
            continue
        timestamp = datetime.fromisoformat(row['timestamp_utc'].replace('Z', '+00:00'))
        metadata = (row.get('artist') or '', row.get('track') or '')
        if track_id not in tracks:
            tracks[track_id] = dict(count=0, ms=0, first=timestamp, last=timestamp, names=Counter())
        item = tracks[track_id]
        item['count'] += 1
        item['ms'] += row['ms_played']
        item['first'] = min(item['first'], timestamp)
        item['last'] = max(item['last'], timestamp)
        item['names'][metadata] += 1
        audit['included_records'] += 1
        audit['included_listening_ms'] += row['ms_played']
    result = []
    for track_id, item in sorted(tracks.items()):
        # Favor complete metadata, then its frequency; never merge distinct Spotify IDs.
        artist, title = min(item['names'], key=lambda name: (
            -sum(bool(part) for part in name), -item['names'][name], name))
        result.append(dict(spotify_track_id=track_id, artist=artist, track=title,
            record_count=item['count'], listening_ms=item['ms'],
            first_listened_utc=item['first'].isoformat().replace('+00:00', 'Z'),
            last_listened_utc=item['last'].isoformat().replace('+00:00', 'Z'),
            metadata_variant_count=len(item['names'])))
    audit['unique_tracks'] = len(result)
    audit['tracks_with_metadata_variants'] = sum(r['metadata_variant_count'] > 1 for r in result)
    return result, dict(audit)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--records', type=Path, default=ROOT / 'data/spotify/processed/listening_records.jsonl')
    parser.add_argument('--output-dir', type=Path, default=ROOT / 'data/spotify/processed')
    args = parser.parse_args()
    with args.records.open(encoding='utf-8') as f:
        rows, audit = catalog(json.loads(line) for line in f if line.strip())
    args.output_dir.mkdir(parents=True, exist_ok=True)
    with (args.output_dir / 'track_catalog.csv').open('w', encoding='utf-8', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=FIELDS)
        writer.writeheader()
        writer.writerows(rows)
    (args.output_dir / 'track_catalog_summary.json').write_text(
        json.dumps(dict(source='spotify_extended_streaming_history',
                       audio_features_fetched=False, audit=audit), indent=2) + '\n', encoding='utf-8')
    print(f"Catalog: {len(rows):,} unique tracks; {audit.get('included_records', 0):,} listening records.")
    print(f"Excluded: {audit.get('records_without_valid_track_id', 0)} records without a valid Spotify track ID.")


if __name__ == '__main__':
    main()
