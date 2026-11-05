"""Synthetic regression checks; no personal export content in fixtures."""
import argparse
import csv
from datetime import date, timedelta
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import analyze_spotify_locations as pipeline
import test_spotify_features as probe


def options(**kwargs):
    values = dict(day_share=.6, period_share=.75, max_gap=21, bridge_days=7,
                  bridge_active_days=3, min_span=28, min_active_days=10, min_hours=3)
    values.update(kwargs)
    return argparse.Namespace(**values)


def day_records(start, n, country):
    return {start + timedelta(days=i): [dict(connection_country=country, ms_played=3600000)] for i in range(n)}


class LocationTests(unittest.TestCase):
    def test_sparse_2018_is_seeded_without_inventing_continuity(self):
        days = day_records(date(2018, 3, 27), 3, 'JP')
        days.update(day_records(date(2018, 7, 21), 1, 'JP'))
        periods = pipeline.infer_periods(days, options())
        self.assertEqual(len(periods), 2)
        seeds = [pipeline.location_seed(p, f'R{i:03}') for i, p in enumerate(periods, 1)]
        self.assertEqual(seeds[0]['start_date'], '2018-03-27')
        self.assertEqual(seeds[0]['end_date_exclusive'], '2018-03-30')
        self.assertEqual(seeds[1]['start_date'], '2018-07-21')
        self.assertTrue(all(r['city'] == '' for r in seeds))
        self.assertTrue(all(set(r) == set(pipeline.MANUAL_FIELDS) for r in seeds))
        self.assertFalse(pipeline.transitions(periods))

    def test_sustained_change_and_short_interruption(self):
        days = day_records(date(2024, 1, 1), 65, 'JP')
        days[date(2024, 1, 20)] = [dict(connection_country='GB', ms_played=3600000)]
        days.update(day_records(date(2024, 3, 6), 65, 'US'))
        periods = pipeline.infer_periods(days, options())
        self.assertEqual([p['country'] for p in periods], ['JP', 'US'])
        self.assertEqual(periods[0]['other_country_records'], 1)
        changes = pipeline.transitions(periods)
        self.assertEqual(len(changes), 1)
        self.assertEqual(changes[0]['candidate_date'], '2024-03-06')
        self.assertEqual(changes[0]['confidence'], 'high')

    def test_long_silence_is_not_continuity(self):
        days = day_records(date(2024, 1, 1), 5, 'JP')
        days.update(day_records(date(2024, 3, 1), 5, 'JP'))
        periods = pipeline.infer_periods(days, options())
        self.assertEqual(len(periods), 2)
        self.assertTrue(all(p['classification'] == 'short_or_sparse' for p in periods))
        self.assertFalse(pipeline.transitions(periods))

    def test_mixed_and_zero_days_are_not_support(self):
        days = {date(2024, 1, 1): [dict(connection_country=c, ms_played=1000) for c in ['JP', 'GB']],
                date(2024, 1, 2): [dict(connection_country='US', ms_played=0)]}
        self.assertFalse(pipeline.infer_periods(days, options()))

    def test_large_transition_gap_lowers_confidence(self):
        days = day_records(date(2024, 1, 1), 65, 'JP')
        days.update(day_records(date(2024, 5, 1), 65, 'US'))
        changes = pipeline.transitions(pipeline.infer_periods(days, options()))
        self.assertEqual(changes[0]['confidence'], 'low')

    def test_merge_deduplicate_privacy_and_empty_month(self):
        with tempfile.TemporaryDirectory() as tmp:
            raw = Path(tmp)
            first = dict(ts='2024-01-31T23:00:00Z', conn_country='JP', ms_played=1000,
                         ip_addr='PRIVATE', platform='DEVICE', spotify_track_uri='spotify:track:' + 'a'*22)
            later = dict(ts='2024-03-01T00:00:00Z', conn_country=None, ms_played=0)
            (raw/'a.json').write_text(json.dumps([later, first]))
            (raw/'b.json').write_text(json.dumps([first, dict(ts='bad', ms_played=-1)]))
            records, audit = pipeline.load_records(raw)
            self.assertEqual(len(records), 2)
            self.assertEqual(audit['exact_duplicates_removed'], 1)
            self.assertEqual(audit['invalid_records_excluded'], 1)
            self.assertEqual(records[0]['connection_country'], 'JP')
            self.assertNotIn('PRIVATE', json.dumps(records))
            self.assertNotIn('platform', records[0])
            summary, _ = pipeline.summarize(records)
            self.assertEqual(sum(r['listening_ms'] for r in summary), 1000)
            feb = [r for r in summary if r['month'] == '2024-02']
            self.assertTrue(feb)
            self.assertTrue(all(r['month_has_records'] == 'false' for r in feb))

    def test_manual_split_overlap_and_preservation(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            raw = root/'raw'
            raw.mkdir()
            (raw/'a.json').write_text(json.dumps([dict(ts='2024-01-01T00:00:00Z', conn_country='JP', ms_played=1000)]))
            manual = root/'locations.csv'
            def row(pid, start, end):
                return dict(zip(pipeline.MANUAL_FIELDS, [pid,start,end,'JP','Osaka']))
            pipeline.write_csv(manual, [row('R1','2024-01-01','2024-01-10'),
                                       row('R2','2024-01-10','')], pipeline.MANUAL_FIELDS)
            self.assertFalse(pipeline.validate_manual(manual)[1])
            original = manual.read_bytes()
            subprocess.run([sys.executable, str(Path(pipeline.__file__)), '--raw-dir', str(raw),
                '--manual-file', str(manual), '--output-dir', str(root/'out'),
                '--report', str(root/'report.md')], check=True, capture_output=True)
            self.assertEqual(manual.read_bytes(), original)
            pipeline.write_csv(manual, [row('R1','2024-01-01','2024-01-11'),
                                       row('R2','2024-01-10','')], pipeline.MANUAL_FIELDS)
            self.assertTrue(pipeline.validate_manual(manual)[1])

    def test_probe_stops_on_forbidden_and_never_logs_token(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            records = root/'events.jsonl'
            records.write_text('\n'.join(json.dumps(dict(spotify_track_id=c*22)) for c in 'abc'))
            out = root/'result.json'
            with patch.dict('os.environ', {'SPOTIFY_ACCESS_TOKEN': 'PRIVATE_TOKEN'}, clear=True), \
                 patch.object(sys, 'argv', ['probe','--records',str(records),'--output',str(out)]), \
                 patch.object(probe, 'load_env_file'), \
                 patch.object(probe, 'request_json', return_value=(403, {})) as request:
                probe.main()
            self.assertEqual(request.call_count, 1)
            result = json.loads(out.read_text())
            self.assertEqual(result['status'], 'stopped_access_denied')
            self.assertNotIn('PRIVATE_TOKEN', out.read_text())
            self.assertTrue(result['attempts'][0]['features_missing'])

    def test_dotenv_keeps_environment_priority_and_literal_secrets(self):
        import os
        with tempfile.TemporaryDirectory() as tmp:
            env = Path(tmp) / '.env'
            env.write_text('# local config\nSPOTIFY_CLIENT_ID=file_id\n'
                           'SPOTIFY_CLIENT_SECRET="literal_$(do_not_run)=value"\n'
                           'SPOTIFY_ACCESS_TOKEN=\nUNRELATED_KEY=ignore\n')
            with patch.dict(os.environ, {'SPOTIFY_CLIENT_ID': 'existing_id'}, clear=True):
                probe.load_env_file(env)
                self.assertEqual(os.environ['SPOTIFY_CLIENT_ID'], 'existing_id')
                self.assertEqual(os.environ['SPOTIFY_CLIENT_SECRET'], 'literal_$(do_not_run)=value')
                self.assertNotIn('SPOTIFY_ACCESS_TOKEN', os.environ)
                self.assertNotIn('UNRELATED_KEY', os.environ)


if __name__ == '__main__':
    unittest.main()
