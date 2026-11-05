#!/usr/bin/env python3
"""Inspect supplied Instagram location labels locally, without IP geolocation or residence edits."""
import csv
import json
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main():
    raw = ROOT / 'data/instagram/raw'
    source = 'security_and_login_information/login_and_profile_creation/profile_activity.json'
    data = json.loads((raw / source).read_text(encoding='utf-8'))
    evidence = []
    for index, event in enumerate(data, 1):
        fields = {field['label']: field for field in event.get('label_values', [])}
        location = next((field.get('value') for field in fields.get('Details', {}).get('dict', [])
                         if field.get('label') == 'Location'), None)
        if not location:
            continue
        timestamp = fields.get('Last Login', {}).get('timestamp_value')
        if not isinstance(timestamp, int) or timestamp <= 0:
            continue
        dt = datetime.fromtimestamp(timestamp, timezone.utc)
        # Only allowlisted location, time, event kind and provenance leave memory.
        evidence.append(dict(timestamp_utc=dt.isoformat().replace('+00:00', 'Z'),
            date_utc=dt.date().isoformat(), location_label=location,
            event_type=fields.get('Type', {}).get('value', ''),
            source_file=source, source_row=index, residence_confirmed='false'))
    evidence.sort(key=lambda row: row['timestamp_utc'])
    out = ROOT / 'data/instagram/processed/instagram_location_evidence.csv'
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open('w', encoding='utf-8', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=['timestamp_utc','date_utc','location_label',
            'event_type','source_file','source_row','residence_confirmed'])
        writer.writeheader()
        writer.writerows(evidence)
    with (ROOT / 'data/manual/locations.csv').open(encoding='utf-8-sig', newline='') as f:
        manual = list(csv.DictReader(f))
    lines = ['# Instagram location review', '',
        'Generated locally. Connection labels do not confirm residence.',
        'The manual residence CSV is never modified.', '',
        f'Location events: {len(evidence)}', '',
        '| Period | Manual city | Location labels (events / distinct UTC days) |',
        '|---|---|---|']
    for period in manual:
        matching = [r for r in evidence if period['start_date'] <= r['date_utc']
                    and (not period['end_date_exclusive'] or r['date_utc'] < period['end_date_exclusive'])]
        counts = Counter(r['location_label'] for r in matching)
        details = []
        for location, count in counts.most_common():
            active = len({r['date_utc'] for r in matching if r['location_label'] == location})
            details.append(f'{location}: {count} / {active}')
        lines.append(f"| {period['period_id']} | {period['city'] or 'Unspecified'} | {'; '.join(details) or 'No location evidence'} |")
    lines += ['', '## Interpretation and privacy', '',
        '- Timestamps use UTC. Screenshot dates may use a different time zone.',
        '- Conflicting city labels are retained as uncertainty, not inferred travel.',
        '- Missing records do not establish absence or residence.',
        '- IP addresses, cookies, device IDs, email and phone fields are excluded.',
        '- Inputs, evidence CSV and this report remain local and gitignored.', '']
    report = ROOT / 'docs/instagram/location_review.md'
    report.parent.mkdir(parents=True, exist_ok=True)
    report.write_text('\n'.join(lines), encoding='utf-8')
    print(f'Extracted {len(evidence)} location events; residence CSV unchanged.')


if __name__ == '__main__':
    main()
