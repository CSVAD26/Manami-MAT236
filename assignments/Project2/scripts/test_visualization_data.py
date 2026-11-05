import unittest

from build_visualization_data import build_data


class VisualizationDataTests(unittest.TestCase):
    def test_boundaries_travel_missing_features_and_totals(self):
        places = [dict(period_id='R001', start_date='2024-01-01', end_date_exclusive='2024-01-15',
                       country='JP', city='Tokyo'),
                  dict(period_id='R002', start_date='2024-01-15', end_date_exclusive='2024-02-01',
                       country='Europe', city='')]
        def record(day, ms, country='GB', track_id='a'*22):
            return dict(timestamp_utc=day+'T00:00:00Z', ms_played=ms, connection_country=country,
                        spotify_track_id=track_id, artist='Artist', track='Track', media_type='audio_or_unknown')
        features = {'a'*22:dict(valence='0',energy='1',danceability='',provider='reccobeats',feature_status='partial')}
        data = build_data([record('2023-12-31',10),record('2024-01-14',20),
                           record('2024-01-15',30),record('2024-01-15',40),
                           record('2024-02-01',50,track_id=None)],places,features)
        january = [r for r in data['listening'] if r['month']=='2024-01']
        self.assertEqual(len(january),2)  # A month can contain multiple places.
        self.assertEqual([r['period_id'] for r in january],['R001','R002'])
        self.assertEqual(january[1]['listening_ms'],70)
        self.assertEqual(january[0]['connection_country'],'GB')  # Preserve travel connection country.
        self.assertEqual(data['locations'][1]['location_type'],'travel')
        self.assertEqual(data['tracks'][0]['valence'],0)
        self.assertIsNone(data['tracks'][0]['danceability'])
        daily = data['daily_listening']
        self.assertEqual(sum(r['record_count'] for r in daily), 5)
        self.assertEqual(sum(r['listening_ms'] for r in daily), 150)
        self.assertEqual([r['date'] for r in daily], ['2023-12-31', '2024-01-14', '2024-01-15', '2024-02-01'])
        self.assertEqual(daily[2]['listening_ms'], 70)
        self.assertEqual(daily[2]['period_id'], 'R002')
        self.assertEqual(data['summary']['record_count'],5)
        self.assertEqual(data['summary']['listening_ms'],150)
        self.assertEqual(data['summary']['location_unassigned_ms'],60)
        self.assertEqual(data['summary']['records_without_track_id'],1)

    def test_overlapping_manual_places_stop_instead_of_guessing(self):
        places=[dict(period_id='a',start_date='2024-01-01',end_date_exclusive='2024-02-01'),
                dict(period_id='b',start_date='2024-01-20',end_date_exclusive='2024-03-01')]
        with self.assertRaises(ValueError):
            build_data([],places,{})


if __name__=='__main__':
    unittest.main()
