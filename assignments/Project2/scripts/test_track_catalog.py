import unittest

from prepare_track_catalog import catalog


class CatalogTests(unittest.TestCase):
    def test_unique_id_matching_preserves_versions_and_totals(self):
        def event(track_id, timestamp, artist='Artist', track='Title', ms=1000):
            return dict(spotify_track_id=track_id, timestamp_utc=timestamp,
                        artist=artist, track=track, ms_played=ms, ip_addr='DO_NOT_EXPORT')
        rows, audit = catalog([
            event('a'*22, '2026-01-02T00:00:00Z', artist=None, track=None, ms=0),
            event('a'*22, '2025-12-31T23:59:59Z', ms=2000),
            event('b'*22, '2026-01-01T00:00:00Z', ms=3000),
            event(None, '2026-01-01T00:00:00Z', ms=4000),
        ])
        self.assertEqual(len(rows), 2)  # Same title, different IDs: keep separate recordings.
        self.assertEqual(rows[0]['record_count'], 2)
        self.assertEqual(rows[0]['track'], 'Title')
        self.assertEqual(rows[0]['first_listened_utc'], '2025-12-31T23:59:59Z')
        self.assertEqual(rows[0]['last_listened_utc'], '2026-01-02T00:00:00Z')
        self.assertEqual(sum(r['listening_ms'] for r in rows), 5000)
        self.assertEqual(audit['included_listening_ms'] + audit['excluded_listening_ms'], 9000)
        self.assertEqual(audit['records_without_valid_track_id'], 1)
        self.assertNotIn('ip_addr', rows[0])


if __name__ == '__main__':
    unittest.main()
