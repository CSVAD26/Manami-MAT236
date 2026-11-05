import unittest
from unittest.mock import patch
from urllib.error import HTTPError

from fetch_reccobeats_features import build_plan, validate_features, map_tracks, Client, ApiStopped


class ReccoBeatsTests(unittest.TestCase):
    def test_round_robin_uses_playtime_and_deduplicates_ids(self):
        def event(year, track, ms):
            return dict(timestamp_utc=f'{year}-01-01T00:00:00Z', spotify_track_id=track*22,
                        ms_played=ms, artist='Artist', track='Title')
        plan, queue, _ = build_plan([event(2020,'a',10),event(2020,'b',20),
            event(2021,'c',30),event(2021,'b',5),event(2020,'a',5)],2)
        self.assertEqual([(r['rank'],r['year']) for r in plan],[(1,'2020'),(1,'2021'),(2,'2020'),(2,'2021')])
        self.assertEqual(queue,['b'*22,'c'*22,'a'*22])

    def test_missing_features_are_not_fabricated(self):
        values=validate_features(dict(valence=0,energy=True,danceability=1.2))
        self.assertEqual(values,dict(valence=0,energy=None,danceability=None))

    def test_matches_by_href_not_response_order(self):
        items=[dict(id='uuid-b',href='https://open.spotify.com/track/'+'b'*22),
               dict(id='uuid-x',href='https://open.spotify.com/track/'+'x'*22),
               dict(id='uuid-a',href='https://open.spotify.com/track/'+'a'*22)]
        mapped=map_tracks(items,{'a'*22,'b'*22})
        self.assertEqual(mapped['a'*22][0]['id'],'uuid-a')
        self.assertNotIn('x'*22,mapped)

    def test_rate_limit_saves_cooldown_without_repeated_requests(self):
        state={}
        checkpoint=[]
        error=HTTPError('https://api.reccobeats.com',429,'rate limit',{'Retry-After':'120'},None)
        with patch('fetch_reccobeats_features.urllib.request.urlopen',side_effect=error) as request, \
             patch('fetch_reccobeats_features.time.sleep'):
            with self.assertRaises(ApiStopped):
                Client(1.5,state,lambda:checkpoint.append(True)).get('/track',['a'*22])
        self.assertEqual(request.call_count,1)
        self.assertTrue(checkpoint)
        self.assertIn('resume_after_epoch',state)

    def test_feature_not_found_remains_missing_without_retry(self):
        error=HTTPError('https://api.reccobeats.com',404,'not found',{},None)
        with patch('fetch_reccobeats_features.urllib.request.urlopen',side_effect=error) as request, \
             patch('fetch_reccobeats_features.time.sleep'):
            result=Client(1.5,{},lambda:None).get('/audio-features',['known-provider-id'])
        self.assertEqual(result,[])
        self.assertEqual(request.call_count,1)


if __name__=='__main__':
    unittest.main()
