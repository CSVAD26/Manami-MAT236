# Project 2: MUSIC ORBIT

By Manami Nakagawa

![MUSIC ORBIT demo at 3× speed](visualization/music-orbit-3x.gif)

What would my listening history look like if I could see it gathering around the places where I lived? MUSIC ORBIT explores this question using my Spotify history. Songs arrive from different directions and settle around cities as colored dots. As time passes, familiar songs grow larger, and the map gradually fills with the music I have returned to over the years. I made a browser version and then tried bringing it into VR with Meta Quest 3.

## Idea

When I thought about a service I had used for a long time, Spotify was the first one that came to mind. I downloaded my history and found records from March 2018 to October 2026. I have moved quite often, and the residence timeline I put together covers seven cities across Japan, the UK, and the US, from July 2019 to October 2026. Music has been with me through those changes.

This made me wonder whether I listened to different kinds of music depending on where I lived. Maybe a change in my surroundings, or how I felt at the time, would show up in the songs I chose. I did not know whether there would be a clear pattern, but I wanted to see what I could find.

I chose a globe because the places mattered as much as the dates. I also liked the idea of music arriving from space and collecting around a city. Instead of showing everything at once, I wanted to watch the listening history build up and recognize the songs and places along the way.

## Data Processing and Color

I started with Spotify's Extended Streaming History export. Python scripts combine the yearly JSON files, remove exact duplicates, and put the records in chronological order. Each record includes information such as the track, artist, listening duration, timestamp, and connection country.

Working out where I was took some manual checking. A connection country could suggest a move, but it could not tell me which city I lived in. I used Instagram location records as another reference and filled in a CSV with my residence periods. The visualization connects the listening records to cities using this edited file. Raw exports and personal datasets stay out of Git, and the processed records leave out unnecessary information such as IP addresses and device identifiers.

To decide the colors, I needed information about how the music sounds. I initially planned to use Spotify's Audio Features API, but Spotify [restricted access for new Web API use cases in November 2024](https://developer.spotify.com/blog/2024-11-27-changes-to-the-web-api). I used [ReccoBeats](https://reccobeats.com/docs/apis/get-track-audio-features) instead, matching songs by Spotify ID. I started with highly ranked songs across different years and saved the results locally to avoid requesting the same information again.

The colors use two features: **valence** and **energy**. Valence describes how positive or negative a song sounds. I mapped lower values to blue and higher values through purple into orange, red, and gold. Energy describes intensity and controls lightness, so lower-energy songs appear darker and higher-energy songs brighter. I also collected danceability, but did not use it for the final colors. Songs with missing features appear gray.

<img src="visualization/color-map.svg" alt="Valence × Energy color map: valence increases from left to right, and energy increases from bottom to top" width="400">

I referred to studies by [Lindborg and Friberg](https://pmc.ncbi.nlm.nih.gov/articles/PMC4671663/) and [Wilms and Oberfeld](https://doi.org/10.1007/s00426-017-0880-8) while thinking about music, emotion, and color. Blue for darker-sounding music and warmer colors for positive-sounding music felt understandable to me. Still, these colors describe characteristics of the songs. They cannot tell me exactly how I felt when I listened to them.

## Functionality and Design Principles

The date advances automatically, and a slider lets the viewer go back to another point in time. When the city changes, the globe turns to focus on the new place. Between moves, it stays still unless the viewer rotates or zooms it. Lines connect the cities so that the sequence of moves remains visible.

A color legend in both browser versions and inside VR shows valence from left to right and energy from bottom to top, with gray for missing audio features. It uses the same color calculation as the songs. The browser legend can be collapsed and starts closed on small screens. These colors describe the songs, not my mood.

Songs travel toward their cities along curved paths. I wanted them to come from different directions, as though the music was arriving through the space around the viewer. These paths are part of the animation, not actual travel routes.

At first, separate dots made it look as though I listened to many more different songs than I expected. Since I often repeat the same music, I changed this so that listening to the same song in the same city makes one dot grow. Each listening day contributes arrivals, while the settled dots keep the earlier history visible. Songs need at least 30 seconds of total listening across the mapped history to be included; this is a cumulative threshold, not a filter on each play.

The panel shows the year's top song, ranked by total listening time, with an official Spotify player. I also made a CSV where I can set a starting position for each track, so I can choose a familiar part of the song to accompany the scene. When consecutive years share the same track, playback continues without restarting, using the starting position set for the first year.

In VR, moving one hand while pinching rotates the map. Pinching with both hands and moving them apart or together zooms in or out; holding both hands in fists also works. Inside Earth adjusts the map's distance in the direction I was looking when the zoom started, so places actually appear larger or smaller rather than only changing the sphere's radius. Pointing at a panel button and pinching selects it, while holding a pinch on the timeline lets the viewer change the date. The view resets when the city changes. These controls require hand tracking from the headset.

The rotation gesture also accepts a pinch with the other fingers curled, and uses the headset's pinch events alongside fingertip positions. The timeline pauses during map gestures and resumes shortly after release. A short message below the VR date shows whether hands are tracked or a rotation or resize gesture is active.

When the city changes in Inside Earth, the destination is brought to the viewer's current forward heading. Between city changes the map stays in place, so looking around does not drag it along with the headset.

## Process and Iteration

I began with the p5.js browser version, trying different ways to arrange the dots and show the incoming songs. I expected the colors to lean more strongly in one direction during certain periods. Instead, they were quite mixed. The result on a screen felt a little less interesting than I had imagined, and I started wondering what it would feel like to be inside it.

I also noticed a difference in the incoming lines between p5.js and Three.js. In my p5.js version, they looked more angular and moved in noticeable steps, while the Three.js version felt smoother. I built the trails differently in each version: short connected segments in p5.js and a short tail behind each moving dot in Three.js. This may explain part of the difference. I preferred the smoother-looking arrivals for VR.

| p5.js | Three.js |
| --- | --- |
| <img src="visualization/p5.png" alt="Incoming trails in the p5.js version" width="440"> | <img src="visualization/three.png" alt="Incoming trails in the Three.js version" width="440"> |

I had never used Meta Quest 3 before this project. Alongside the globe, I made an “Inside Earth” version, where the viewer is at the center of a spherical world map. On a 2D screen, I preferred the globe because it was easier to understand the geography. In XR, however, Inside Earth seemed to make more sense when I looked around and moved. The map surrounded me, and the arriving songs gave me something to follow beyond the view directly in front of me.

Spotify was more difficult to get working in VR. Music plays in the normal browser view, but entering VR or changing tracks can interrupt it. This is still something I would like to improve.

### AI Assistance

After working on the p5.js version, I wanted to try making an XR version. I was unfamiliar with Three.js and WebXR, so I used AI assistance to work through the implementation, especially the hand interactions and connecting Spotify playback to the timeline.

## Folder Structure

```text
scripts/          Data preprocessing and checks
visualization/    Color map and comparison images
web/
  p5/             p5.js browser version
  xr/             Hand controls, VR panel, and Inside Earth map
  app.js          Three.js globe and WebXR entry point
  index.html      Main browser page
  *.mjs           Shared data, rendering, and Spotify playback code
  assets/         Map geometry

data/             Private raw, manual, and processed data; gitignored
```

The main CSV files are listed below. They are kept locally under `data/` and excluded from Git.

| File | What it contains |
| --- | --- |
| `data/manual/locations.csv` | Residence periods: period ID, start date, exclusive end date, country, and city. This is where I edit where I lived and when. |
| `data/manual/spotify_playback.csv` | Spotify playback settings for each year: track ID, artist, title, and starting position in seconds. |
| `data/reccobeats/processed/audio_features.csv` | Retrieved musical features, including valence, energy, and danceability, matched to Spotify tracks. |

With the private data prepared, run these commands from the Project2 directory:

```sh
python3 web/build.py
python3 -m http.server 8000 --directory web/dist --bind 127.0.0.1
```

Open `http://localhost:8000/` for the Three.js globe, `/p5/` for the p5.js version, or `/?view=surround` for Inside Earth. The generated site contains personal data, so I keep it local.

## Reflections

One thing I found interesting was how often I returned to the same songs. My annual top song was the same in 2023 and 2024, and another song was at the top in both 2025 and 2026. I knew I liked repeating favorites, but seeing them stay at the top for two years made that habit more obvious.

At the same time, the monthly top songs changed quite a lot. I am still finding new music, even if the annual rankings make it look as though I only listen to a few favorites. The variety in the color map also surprised me. I had expected a stronger bias, but I seem to listen to songs with quite different characteristics.

I am not sure I can draw a clear connection between moving somewhere and changing my music or mood. The patterns were less obvious than I expected, but I enjoyed finding that out rather than forcing the data to fit my original idea.

I had wanted to try XR for a long time, and this project finally gave me a reason to do it. There are still problems with playback and interaction, but it was exciting to see something I had first made on a screen become a space I could look around in. I would like to keep exploring how music could make that experience feel more personal.
