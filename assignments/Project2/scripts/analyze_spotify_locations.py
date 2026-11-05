#!/usr/bin/env python3
"""Local-only Spotify country evidence pipeline. Python 3.10+, standard library only."""
import argparse
import csv
import hashlib
import json
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
MANUAL_FIELDS = ['period_id', 'start_date', 'end_date_exclusive', 'country', 'city']


def write_csv(path, rows, fields):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('w', encoding='utf-8', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)


def load_records(raw, keep_duplicates=False):
    files = sorted(raw.rglob('*.json'))
    if not files:
        raise ValueError(f'JSON files not found: {raw}')
    records, seen, audit = [], set(), Counter()
    for path in files:
        data = json.loads(path.read_text(encoding='utf-8-sig'))
        if not isinstance(data, list):
            raise ValueError(f'Expected an array: {path.name}')
        for index, row in enumerate(data):
            audit['input_records'] += 1
            if not isinstance(row, dict):
                raise ValueError(f'Expected an object: {path.name}:{index + 1}')
            fingerprint = hashlib.sha256(json.dumps(row, sort_keys=True,
                ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()
            if fingerprint in seen and not keep_duplicates:
                audit['exact_duplicates_removed'] += 1
                continue
            seen.add(fingerprint)
            try:
                ts = datetime.fromisoformat(row['ts'].replace('Z', '+00:00'))
                if ts.tzinfo is None:
                    raise ValueError('timestamp must include timezone')
                ts = ts.astimezone(timezone.utc)
                ms = row['ms_played']
                if isinstance(ms, bool) or not isinstance(ms, int) or ms < 0:
                    raise ValueError('ms_played must be a nonnegative integer')
            except (KeyError, TypeError, ValueError, AttributeError):
                audit['invalid_records_excluded'] += 1
                continue
            country = row.get('conn_country')
            country = country.strip().upper() if isinstance(country, str) else ''
            if not re.fullmatch('[A-Z]{2}', country):
                country = 'UNKNOWN'
                audit['unknown_country_records'] += 1
            uri = row.get('spotify_track_uri') or ''
            match = re.fullmatch(r'spotify:track:([A-Za-z0-9]{22})', uri)
            # Only whitelisted fields leave memory. Never export raw row or its hash.
            records.append(dict(timestamp_utc=ts.isoformat().replace('+00:00', 'Z'),
                connection_country=country, ms_played=ms,
                artist=row.get('master_metadata_album_artist_name'),
                track=row.get('master_metadata_track_name'),
                spotify_track_id=match.group(1) if match else None,
                source_file=path.relative_to(raw).as_posix(), source_row=index + 1,
                media_type='video' if 'video' in path.name.lower() else 'audio_or_unknown'))
    records.sort(key=lambda r: (datetime.fromisoformat(r['timestamp_utc'].replace('Z', '+00:00')),
                               r['source_file'], r['source_row']))
    if not records:
        raise ValueError('No valid records')
    audit['files'] = len(files)
    audit['retained_records'] = len(records)
    audit['zero_duration_records'] = sum(r['ms_played'] == 0 for r in records)
    return records, audit


def summarize(records):
    monthly, days = defaultdict(list), defaultdict(list)
    for r in records:
        monthly[(r['timestamp_utc'][:7], r['connection_country'])].append(r)
        days[date.fromisoformat(r['timestamp_utc'][:10])].append(r)
    first, last = min(days), max(days)
    months = []
    current = first.replace(day=1)
    while current <= last:
        months.append(current.strftime('%Y-%m'))
        current = (current.replace(day=28) + timedelta(days=4)).replace(day=1)
    countries = sorted({r['connection_country'] for r in records} | {'JP', 'GB', 'US'})
    summary = []
    for month in months:
        total_ms = sum(r['ms_played'] for c in countries for r in monthly[(month, c)])
        total_n = sum(len(monthly[(month, c)]) for c in countries)
        for country in countries:
            rows = monthly[(month, country)]
            ms = sum(r['ms_played'] for r in rows)
            summary.append(dict(month=month, connection_country=country,
                record_count=len(rows), listening_ms=ms, listening_hours=round(ms / 3600000, 6),
                active_days=len({r['timestamp_utc'][:10] for r in rows if r['ms_played'] > 0}),
                listening_share=round(ms / total_ms, 6) if total_ms else '',
                record_share=round(len(rows) / total_n, 6) if total_n else '',
                month_has_records=str(bool(total_n)).lower()))
    return summary, days


def infer_periods(days, args):
    dominant = []
    for day, rows in sorted(days.items()):
        weights = Counter()
        for r in rows:
            if r['ms_played'] > 0:
                weights[r['connection_country']] += r['ms_played']
        if weights:
            country, ms = weights.most_common(1)[0]
            if country != 'UNKNOWN' and ms / sum(weights.values()) >= args.day_share:
                dominant.append((day, country))
    runs = []
    for day, country in dominant:
        if runs and runs[-1]['country'] == country and (day - runs[-1]['end']).days <= args.max_gap:
            runs[-1]['end'] = day
            runs[-1]['days'].append(day)
        else:
            runs.append(dict(country=country, start=day, end=day, days=[day]))
    # Bridge only brief, sparsely supported interruptions; preserve them in the report.
    changed = True
    while changed:
        changed = False
        for i in range(len(runs) - 2):
            left, middle, right = runs[i:i + 3]
            if (left['country'] == right['country']
                    and (right['start'] - left['end']).days <= args.bridge_days
                    and len(middle['days']) <= args.bridge_active_days):
                merged = dict(country=left['country'], start=left['start'], end=right['end'],
                              days=left['days'] + right['days'])
                runs[i:i + 3] = [merged]
                changed = True
                break
    periods = []
    for run in runs:
        rows = [r for day, events in days.items() if run['start'] <= day <= run['end'] for r in events]
        own = [r for r in rows if r['connection_country'] == run['country']]
        ms = sum(r['ms_played'] for r in own)
        total = sum(r['ms_played'] for r in rows)
        share = ms / total if total else 0
        span = (run['end'] - run['start']).days + 1
        active = len(run['days'])
        sustained = (span >= args.min_span and active >= args.min_active_days
                     and ms >= args.min_hours * 3600000 and share >= args.period_share)
        confidence = ('high' if sustained and active >= 20 and share >= .9 and span >= 60
                      else 'medium' if sustained else 'low')
        periods.append(dict(candidate_id=f"C{run['start'].isoformat()}-{run['country']}",
            country=run['country'], first_observed=run['start'].isoformat(),
            last_observed=run['end'].isoformat(), span_days=span, dominant_active_days=active,
            record_count=len(own), listening_hours=round(ms / 3600000, 6),
            country_listening_share=round(share, 6),
            classification='sustained_candidate' if sustained else 'short_or_sparse',
            confidence=confidence, other_country_records=len(rows) - len(own)))
    return periods


def transitions(periods):
    sustained = [p for p in periods if p['classification'] == 'sustained_candidate']
    result = []
    for previous, new in zip(sustained, sustained[1:]):
        if previous['country'] == new['country']:
            continue
        gap = (date.fromisoformat(new['first_observed']) - date.fromisoformat(previous['last_observed'])).days
        confidence = 'low' if gap > 21 else ('high' if previous['confidence'] == new['confidence'] == 'high' else 'medium')
        result.append(dict(transition_id=f"T{new['first_observed']}-{new['country']}",
            from_country=previous['country'], to_country=new['country'],
            candidate_date=new['first_observed'], previous_last_observed=previous['last_observed'],
            uncertainty_start=previous['last_observed'], uncertainty_end=new['first_observed'],
            observation_gap_days=gap, confidence=confidence,
            from_candidate_id=previous['candidate_id'], to_candidate_id=new['candidate_id'],
            new_span_days=new['span_days'], new_dominant_active_days=new['dominant_active_days'],
            new_listening_hours=new['listening_hours'], new_country_share=new['country_listening_share'],
            evidence='sustained_connection_change; residence_unconfirmed' + ('; sparse_boundary' if gap > 21 else '')))
    return result


def location_seed(period, period_id):
    return dict(period_id=period_id, start_date=period['first_observed'],
        end_date_exclusive=(date.fromisoformat(period['last_observed']) + timedelta(days=1)).isoformat(),
        country=period['country'], city='')


def validate_manual(path):
    with path.open(encoding='utf-8-sig', newline='') as f:
        reader = csv.DictReader(f)
        if reader.fieldnames != MANUAL_FIELDS:
            raise ValueError(f'{path}: expected columns {MANUAL_FIELDS}')
        rows = list(reader)
    ids, intervals, warnings = set(), [], []
    for n, row in enumerate(rows, 2):
        if not row['period_id'] or row['period_id'] in ids:
            raise ValueError(f'locations.csv line {n}: period_id must be unique and nonempty')
        ids.add(row['period_id'])
        start = date.fromisoformat(row['start_date']) if row['start_date'] else None
        end = date.fromisoformat(row['end_date_exclusive']) if row['end_date_exclusive'] else None
        if end and (not start or end <= start):
            raise ValueError(f'locations.csv line {n}: end must be after start')
        if row['country'] and row['country'] != 'Europe' and not re.fullmatch('[A-Z]{2}', row['country']):
            raise ValueError(f'locations.csv line {n}: country must be a two-letter code or Europe')
        if start:
            intervals.append((start, end or date.max, row['period_id']))
    intervals.sort()
    for i, left in enumerate(intervals):
        for right in intervals[i + 1:]:
            if right[0] >= left[1]:
                break
            warnings.append(f'Overlapping periods: {left[2]} / {right[2]}. Correct before joining.')
    return rows, warnings


def report(records, audit, summary, days, periods, changes, manual, warnings, args):
    lines = ['# Connection-country timeline review', '',
        'Regenerated on each run. Save manual corrections in `data/manual/locations.csv`.', '',
        '## Coverage', '',
        f"- UTC: {records[0]['timestamp_utc']} to {records[-1]['timestamp_utc']}",
        f"- Files: {audit['files']}; input records: {audit['input_records']:,}; retained: {len(records):,}.",
        f"- Exact duplicates removed: {audit['exact_duplicates_removed']}; invalid records excluded: {audit['invalid_records_excluded']}.",
        f"- Zero-duration records: {audit['zero_duration_records']} (counted, but not residence evidence); unknown country: {audit['unknown_country_records']}.",
        f"- Total: {sum(r['ms_played'] for r in records) / 3600000:,.2f} hours, including audio, video and non-track records.",
        '- Duration belongs to the UTC day/month of the ending timestamp; no time-zone or boundary splitting.', '',
        '## Rules and limitations', '',
        f'- Dominant country: at least {args.day_share:.0%} of daily listening time. Ties and mixed days below the threshold have none.',
        f'- Split same-country dominant days if the gap exceeds {args.max_gap} days.',
        f'- Bridge up to {args.bridge_active_days} intervening dominant days when the same-country endpoints are within {args.bridge_days} days.',
        f'- Sustained candidate: span >= {args.min_span} days, >= {args.min_active_days} dominant days, >= {args.min_hours:g} hours, share >= {args.period_share:.0%}.',
        '- High confidence additionally requires 60 days, 20 dominant days and 90% time share. Other sustained candidates are medium; short/sparse periods are low.',
        '- Transitions require different sustained countries: a boundary gap over 21 days is low; two high sides are high; otherwise medium.',
        '- Confidence describes heuristic evidence strength, not probability or confirmed residence. Long trips can also qualify.',
        '- Short or sparse records may reflect trips, VPNs or isolated events; the cause is unknown. Silence does not establish presence.',
        '- Country codes never establish cities or detect moves within a country.',
        '- Only exact JSON duplicates are removed; use --keep-duplicates to retain them.', '',
        '## Sustained connection-country candidates (residence unconfirmed)', '',
        '| ID | Country | First to last observation (UTC) | Span/dominant days | Hours | Time share | Confidence |',
        '|---|---|---|---:|---:|---:|---|']
    for p in periods:
        if p['classification'] == 'sustained_candidate':
            lines.append(f"| {p['candidate_id']} | {p['country']} | {p['first_observed']} to {p['last_observed']} | {p['span_days']}/{p['dominant_active_days']} | {p['listening_hours']:.1f} | {p['country_listening_share']:.1%} | {p['confidence']} |")
    lines += ['', '## Candidate country transitions', '',
        'The candidate date is the first supporting day of the new period. Observation gaps are not confidence intervals for actual moves.', '']
    for t in changes:
        lines.append(f"- **{t['candidate_date']} {t['from_country']} to {t['to_country']}** ({t['confidence']}): previous last observation {t['previous_last_observed']}; gap {t['observation_gap_days']} days; new span {t['new_span_days']} days / {t['new_dominant_active_days']} dominant days, {t['new_listening_hours']:.1f} hours, share {t['new_country_share']:.1%}.")
    lines += ['', '## Short or sparse periods (cause unknown)', '']
    for p in periods:
        if p['classification'] != 'sustained_candidate':
            lines.append(f"- {p['first_observed']} to {p['last_observed']}: {p['country']}, {p['dominant_active_days']} dominant days, {p['record_count']} records, {p['listening_hours']:.2f} hours.")
    lines += ['', '## Minority countries and mixed days', '',
        'All countries remain in the monthly CSV. See `data/spotify/processed/daily_country_evidence.csv` for mixed days and bridged connections.', '',
        '| Country | Records | Hours |', '|---|---:|---:|']
    for c in sorted({r['connection_country'] for r in records}):
        own = [r for r in records if r['connection_country'] == c]
        lines.append(f"| {c} | {len(own)} | {sum(r['ms_played'] for r in own)/3600000:.2f} |")
    lines += ['', '## Long recording gaps', '']
    for left, right in zip(sorted(days), sorted(days)[1:]):
        if (right - left).days > args.max_gap:
            lines.append(f'- {left} to {right}: {(right-left).days-1} days without records. Residence is not interpolated.')
    lines += ['', '## Manually edited periods', '',
        f'{len(manual)} rows; managed as a user-edited location list without a confirmation-status column.',
        *[f'- {w}' for w in warnings], '',
        'See [README](../../README.md) for editing and splitting periods. Inferred transitions stay separate from manual residence.', '']
    return '\n'.join(lines)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--raw-dir', type=Path, default=ROOT / 'data/spotify/raw')
    parser.add_argument('--output-dir', type=Path, default=ROOT / 'data/spotify/processed')
    parser.add_argument('--manual-file', type=Path, default=ROOT / 'data/manual/locations.csv')
    parser.add_argument('--report', type=Path, default=ROOT / 'docs/spotify/location_review.md')
    parser.add_argument('--day-share', type=float, default=.6)
    parser.add_argument('--period-share', type=float, default=.75)
    parser.add_argument('--min-span', type=int, default=28)
    parser.add_argument('--min-active-days', type=int, default=10)
    parser.add_argument('--min-hours', type=float, default=3)
    parser.add_argument('--max-gap', type=int, default=21)
    parser.add_argument('--bridge-days', type=int, default=7)
    parser.add_argument('--bridge-active-days', type=int, default=3)
    parser.add_argument('--keep-duplicates', action='store_true')
    args = parser.parse_args()
    if not (.5 < args.day_share <= 1 and 0 < args.period_share <= 1):
        parser.error('day-share must be >.5 and <=1; period-share must be >0 and <=1')
    if min(args.min_span, args.min_active_days, args.max_gap, args.bridge_days) < 1 or args.min_hours < 0 or args.bridge_active_days < 0:
        parser.error('invalid duration/count thresholds')
    records, audit = load_records(args.raw_dir, args.keep_duplicates)
    summary, days = summarize(records)
    periods = infer_periods(days, args)
    changes = transitions(periods)
    # Never overwrite manual edits, even when inputs or inference parameters change.
    if not args.manual_file.exists():
        seeds = [location_seed(p, f'R{i:03}')
            for i, p in enumerate((p for p in periods if p['country'] in {'JP','GB','US'}), 1)]
        write_csv(args.manual_file, seeds, MANUAL_FIELDS)
    manual, warnings = validate_manual(args.manual_file)
    write_csv(args.output_dir / 'country_summary.csv', summary, list(summary[0]))
    daily = []
    for day, rows in sorted(days.items()):
        weights = Counter()
        for row in rows:
            weights[row['connection_country']] += row['ms_played']
        total = sum(weights.values())
        leader, leading_ms = weights.most_common(1)[0]
        representative = leader if total and leader != 'UNKNOWN' and leading_ms / total >= args.day_share else ''
        for country in sorted(weights):
            daily.append(dict(date_utc=day.isoformat(), connection_country=country,
                record_count=sum(r['connection_country'] == country for r in rows),
                listening_ms=weights[country],
                listening_share=round(weights[country] / total, 6) if total else '',
                dominant_country=representative))
    write_csv(args.output_dir / 'daily_country_evidence.csv', daily, list(daily[0]))
    period_fields = ['candidate_id','country','first_observed','last_observed','span_days',
        'dominant_active_days','record_count','listening_hours','country_listening_share',
        'classification','confidence','other_country_records']
    write_csv(args.output_dir / 'country_periods.csv', periods, period_fields)
    transition_fields = ['transition_id','from_country','to_country','candidate_date',
        'previous_last_observed','uncertainty_start','uncertainty_end','observation_gap_days',
        'confidence','from_candidate_id','to_candidate_id','new_span_days','new_dominant_active_days',
        'new_listening_hours','new_country_share','evidence']
    write_csv(args.output_dir / 'country_transitions.csv', changes, transition_fields)
    with (args.output_dir / 'listening_records.jsonl').open('w', encoding='utf-8') as f:
        for row in records:
            f.write(json.dumps(row, ensure_ascii=False) + '\n')
    manifest = dict(pipeline_version='1.0', audit=dict(audit),
        thresholds={k: v for k, v in vars(args).items() if not isinstance(v, Path)},
        first_timestamp=records[0]['timestamp_utc'], last_timestamp=records[-1]['timestamp_utc'],
        listening_ms=sum(r['ms_played'] for r in records),
        source_files=sorted({r['source_file'] for r in records}))
    (args.output_dir / 'analysis_manifest.json').write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(report(records, audit, summary, days, periods, changes, manual, warnings, args), encoding='utf-8')
    print(f"Processed {len(records):,} records; {len(changes)} country transitions; manual CSV preserved.")
    for warning in warnings:
        print('WARNING:', warning)


if __name__ == '__main__':
    main()
