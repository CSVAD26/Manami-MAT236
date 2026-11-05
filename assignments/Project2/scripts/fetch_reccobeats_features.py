#!/usr/bin/env python3
"""Fetch yearly listening-time leaders, round-robin by rank, with resumable cache."""
import argparse
from collections import Counter, defaultdict
import csv
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
import json
import math
from pathlib import Path
import re
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
FEATURES = ['valence', 'energy', 'danceability']
API = 'https://api.reccobeats.com/v1'


def now():
    return datetime.now(timezone.utc).isoformat()


def save_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix('.tmp')
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    temporary.replace(path)


def write_csv(path, rows, fields):
    with path.open('w', encoding='utf-8', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)


def build_plan(records, top):
    yearly = defaultdict(lambda: defaultdict(lambda: dict(ms=0, count=0)))
    names = defaultdict(Counter)
    for row in records:
        track_id = row.get('spotify_track_id')
        if not isinstance(track_id, str) or not re.fullmatch('[A-Za-z0-9]{22}', track_id):
            continue
        year = row['timestamp_utc'][:4]
        yearly[year][track_id]['ms'] += row['ms_played']
        yearly[year][track_id]['count'] += 1
        names[track_id][(row.get('artist') or '', row.get('track') or '')] += 1
    plan = []
    for year in sorted(yearly):
        ordered = sorted(yearly[year].items(), key=lambda item: (-item[1]['ms'], item[0]))[:top]
        for rank, (track_id, counts) in enumerate(ordered, 1):
            artist, title = names[track_id].most_common(1)[0][0]
            plan.append(dict(year=year, rank=rank, spotify_track_id=track_id, artist=artist,
                             track=title, listening_ms=counts['ms'], record_count=counts['count']))
    plan.sort(key=lambda row: (row['rank'], row['year']))
    queue = list(dict.fromkeys(row['spotify_track_id'] for row in plan))
    return plan, queue, yearly


def validate_features(body):
    return {key: value if type(value := body.get(key)) in (float, int)
            and math.isfinite(value) and 0 <= value <= 1 else None for key in FEATURES}


def spotify_id(body):
    match = re.fullmatch(r'https://open\.spotify\.com/track/([A-Za-z0-9]{22})/?', body.get('href', ''))
    return match.group(1) if match else None


def map_tracks(items, requested):
    matched = defaultdict(list)
    for item in items:
        track_id = spotify_id(item)
        if track_id in requested and item.get('id'):
            matched[track_id].append(item)
    return matched


class ApiStopped(Exception):
    pass


class Client:
    def __init__(self, interval, state, checkpoint):
        self.interval, self.state, self.checkpoint = interval, state, checkpoint
        self.last_request = 0.0

    def get(self, endpoint, ids):
        url = API + endpoint + '?' + urllib.parse.urlencode([('ids', i) for i in ids])
        for attempt in range(2):
            time.sleep(max(0, self.interval - (time.monotonic() - self.last_request)))
            self.last_request = time.monotonic()
            request = urllib.request.Request(url, headers={
                'User-Agent': 'MAT236-personal-data-portrait/1.0', 'Accept': 'application/json'})
            try:
                with urllib.request.urlopen(request, timeout=30) as response:
                    body = json.load(response)
                if not isinstance(body, dict) or not isinstance(body.get('content'), list):
                    raise ApiStopped('unexpected_response_schema')
                return body['content']
            except urllib.error.HTTPError as error:
                if error.code == 404 and endpoint == '/audio-features':
                    return []
                if error.code != 429:
                    raise ApiStopped(f'http_{error.code}') from None
                value = error.headers.get('Retry-After', '')
                try:
                    delay = max(1, float(value))
                except ValueError:
                    try:
                        delay = max(1, parsedate_to_datetime(value).timestamp() - time.time())
                    except (TypeError, ValueError, OverflowError):
                        delay = 30
                self.state['resume_after_epoch'] = time.time() + delay
                self.checkpoint()
                if attempt or delay > 30:
                    raise ApiStopped('rate_limited_checkpoint_saved') from None
                print(f'429: wait {math.ceil(delay)}s, then retry once.', flush=True)
                time.sleep(delay)
            except (urllib.error.URLError, TimeoutError, ValueError, OSError):
                raise ApiStopped('network_or_response_error') from None
        raise ApiStopped('rate_limited')


def export_outputs(output, plan, yearly, state):
    cache = state['tracks']
    top_rows = []
    for row in plan:
        item = cache.get(row['spotify_track_id'], {})
        top_rows.append(dict(row, feature_status=item.get('status', 'not_requested'),
                             **{key: item.get(key) for key in FEATURES}))
    write_csv(output / 'yearly_top_tracks.csv', top_rows,
              ['year','rank','spotify_track_id','artist','track','listening_ms','record_count',
               'feature_status',*FEATURES])
    feature_rows = []
    for track_id, item in sorted(cache.items()):
        feature_rows.append(dict(spotify_track_id=track_id, provider='reccobeats',
            provider_track_id=item.get('provider_track_id'), **{key:item.get(key) for key in FEATURES},
            features_missing=not all(item.get(key) is not None for key in FEATURES),
            feature_status=item['status'], match_method='spotify_id_exact_href',
            retrieved_at_utc=item['retrieved_at_utc'], source_url=item['source_url']))
    write_csv(output / 'audio_features.csv', feature_rows,
        ['spotify_track_id','provider','provider_track_id',*FEATURES,'features_missing',
         'feature_status','match_method','retrieved_at_utc','source_url'])
    coverage = []
    for year, tracks in sorted(yearly.items()):
        total = sum(item['ms'] for item in tracks.values())
        covered = {tid for tid in tracks if cache.get(tid, {}).get('status') == 'available'}
        covered_ms = sum(tracks[tid]['ms'] for tid in covered)
        selected = [row for row in plan if row['year'] == year]
        coverage.append(dict(year=year, total_unique_tracks=len(tracks), top_tracks=len(selected),
            top_tracks_available=sum(row['spotify_track_id'] in covered for row in selected),
            all_tracks_available=len(covered), total_listening_ms=total,
            covered_listening_ms=covered_ms, listening_coverage=round(covered_ms/total, 6) if total else 0))
    write_csv(output / 'yearly_coverage.csv', coverage,
        ['year','total_unique_tracks','top_tracks','top_tracks_available','all_tracks_available',
         'total_listening_ms','covered_listening_ms','listening_coverage'])
    return coverage


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--top', type=int, default=10)
    parser.add_argument('--all', action='store_true', help='Include every ranked track in every year')
    parser.add_argument('--batch-size', type=int, default=9)
    parser.add_argument('--interval', type=float, default=1.5)
    parser.add_argument('--records', type=Path, default=ROOT / 'data/spotify/processed/listening_records.jsonl')
    parser.add_argument('--output-dir', type=Path, default=ROOT / 'data/reccobeats/processed')
    args = parser.parse_args()
    if args.top < 1 or not 1 <= args.batch_size <= 40 or args.interval < 1:
        parser.error('top >=1, batch-size 1..40 and interval >=1 required')
    with args.records.open(encoding='utf-8') as f:
        plan, queue, yearly = build_plan((json.loads(line) for line in f), 10**9 if args.all else args.top)
    args.output_dir.mkdir(parents=True, exist_ok=True)
    cache_path = args.output_dir / 'cache.json'
    state = json.loads(cache_path.read_text()) if cache_path.exists() else dict(tracks={})
    checkpoint = lambda: save_json(cache_path, state)
    pending = [tid for tid in queue if tid not in state['tracks']]
    label = 'All ranks' if args.all else f'Top{args.top}'
    print(f'{label}: {len(plan)} yearly ranks, {len(queue)} unique tracks, {len(pending)} uncached.', flush=True)
    client = Client(args.interval, state, checkpoint)
    try:
        if state.get('resume_after_epoch', 0) > time.time():
            raise ApiStopped('cooldown_active_try_later')
        for start in range(0, len(pending), args.batch_size):
            batch = pending[start:start + args.batch_size]
            matched = map_tracks(client.get('/track', batch), set(batch))
            resolved = {tid: items[0] for tid, items in matched.items() if len(items) == 1}
            lookup = defaultdict(list)
            if resolved:
                features = client.get('/audio-features', [item['id'] for item in resolved.values()])
                for item in features:
                    lookup[item.get('id')].append(item)
            for track_id in batch:
                metadata = resolved.get(track_id)
                values = {key:None for key in FEATURES}
                status = 'ambiguous_match' if len(matched[track_id]) > 1 else 'track_not_found'
                if metadata:
                    candidates = lookup[metadata['id']]
                    if len(candidates) == 1 and spotify_id(candidates[0]) == track_id:
                        values = validate_features(candidates[0])
                        status = 'available' if all(v is not None for v in values.values()) else 'partial'
                    else:
                        status = 'features_not_found' if not candidates else 'ambiguous_match'
                state['tracks'][track_id] = dict(provider_track_id=metadata['id'] if metadata else None,
                    status=status, **values, retrieved_at_utc=now(),
                    source_url=API + '/track/' + metadata['id'] + '/audio-features' if metadata else API + '/track')
            checkpoint()
            export_outputs(args.output_dir, plan, yearly, state)
            print(f'Checkpoint: {min(start + len(batch), len(pending))}/{len(pending)} new tracks processed.', flush=True)
        state['last_run_status'] = 'complete'
    except ApiStopped as error:
        state['last_run_status'] = str(error)
        print(f'Stopped: {error}; completed cache preserved.', flush=True)
    state['last_run_at_utc'] = now()
    checkpoint()
    coverage = export_outputs(args.output_dir, plan, yearly, state)
    for row in coverage:
        print(f"{row['year']}: Top{row['top_tracks']} {row['top_tracks_available']} available; listening coverage {row['listening_coverage']:.1%}.")


if __name__ == '__main__':
    main()
