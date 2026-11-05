#!/usr/bin/env python3
"""Probe <=3 unique Spotify IDs using environment credentials; never bypass denial."""
import argparse
import base64
import json
import os
from datetime import datetime, timezone
from pathlib import Path
import urllib.error
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parents[1]


def load_env_file(path):
    """Read only Spotify keys as literal, single-line values; never execute shell code."""
    if not path.exists():
        return
    allowed = {'SPOTIFY_ACCESS_TOKEN', 'SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET'}
    for line in path.read_text(encoding='utf-8-sig').splitlines():
        line = line.strip()
        if not line or line.startswith('#'):
            continue
        key, separator, value = line.partition('=')
        key = key.strip()
        if not separator or key not in allowed:
            continue
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in {'"', "'"}:
            value = value[1:-1]
        if value:
            os.environ.setdefault(key, value)


def request_json(url, headers=None, data=None):
    req = urllib.request.Request(url, headers=headers or {}, data=data)
    try:
        with urllib.request.urlopen(req, timeout=20) as response:
            return response.status, json.load(response)
    except urllib.error.HTTPError as error:
        # Do not log arbitrary response bodies (or request headers containing secrets).
        return error.code, {}
    except (urllib.error.URLError, TimeoutError, ValueError):
        return None, {}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--limit', type=int, choices=[1, 2, 3], default=3)
    parser.add_argument('--records', type=Path, default=ROOT / 'data/spotify/processed/listening_records.jsonl')
    parser.add_argument('--output', type=Path, default=ROOT / 'data/spotify/processed/audio_features_test.json')
    args = parser.parse_args()
    load_env_file(ROOT / '.env')
    report = dict(checked_at_utc=datetime.now(timezone.utc).isoformat(),
                  provider='spotify_official', status='not_tested_no_credentials', attempts=[])
    token = os.getenv('SPOTIFY_ACCESS_TOKEN')
    client_id, secret = os.getenv('SPOTIFY_CLIENT_ID'), os.getenv('SPOTIFY_CLIENT_SECRET')
    if not token and client_id and secret:
        auth = base64.b64encode(f'{client_id}:{secret}'.encode()).decode()
        code, body = request_json('https://accounts.spotify.com/api/token',
            {'Authorization': f'Basic {auth}', 'Content-Type': 'application/x-www-form-urlencoded'},
            urllib.parse.urlencode({'grant_type': 'client_credentials'}).encode())
        token = body.get('access_token')
        report['token_http_status'] = code
        if not token:
            report['status'] = 'token_request_failed'
    if token:
        ids = []
        with args.records.open(encoding='utf-8') as f:
            for line in f:
                track_id = json.loads(line).get('spotify_track_id')
                if track_id and track_id not in ids:
                    ids.append(track_id)
                if len(ids) == args.limit:
                    break
        report['status'] = 'no_track_ids' if not ids else 'completed'
        for track_id in ids:
            code, body = request_json(f'https://api.spotify.com/v1/audio-features/{track_id}',
                                     {'Authorization': f'Bearer {token}'})
            features = {}
            for feature in ['valence', 'energy', 'danceability']:
                value = body.get(feature)
                features[feature] = value if type(value) in (float, int) and 0 <= value <= 1 else None
            interpretation = {200:'success', 401:'unauthorized_or_expired', 403:'access_denied',
                              404:'not_found', 429:'rate_limited'}.get(code, 'network_or_http_error')
            report['attempts'].append(dict(spotify_track_id=track_id, http_status=code,
                interpretation=interpretation, features=features,
                features_missing=any(v is None for v in features.values())))
            if code != 200:
                report['status'] = 'stopped_' + interpretation
                break  # No retries, token cycling, proxying or alternative credentials.
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f"Spotify probe: {report['status']}; {len(report['attempts'])} track request(s).")


if __name__ == '__main__':
    main()
