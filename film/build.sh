#!/bin/bash
# Full build: site screenshots -> voice (cached) -> word times -> timeline -> picture -> score + effects -> mix -> captions + thumbnail.
#   ./build.sh            1080p preview (30 fps)
#   ./build.sh 4k         4K (60 fps); only when the machine is idle
# Needs: the demo site on :5302 (cd site && npx vite --port 5302), VTUAD_WAV = a public VTUAD vessel clip (default 14.wav).
set -e
cd "$(dirname "$0")"
PY=~/.demo-video-tts/.venv/bin/python
WAV=${VTUAD_WAV:-../data/vtuad/wav/strict_interval_wav/inclusion_4000_exclusion_6000/vessel/14.wav}
mkdir -p out vo
node capture.mjs "$WAV"
# the ship arriving in the same clip (136-144 s), for the Try-a-recording beat
ffmpeg -y -loglevel error -ss 136 -t 8 -i "$WAV" -af "highpass=f=25,loudnorm=I=-24:TP=-3" -ar 48000 -ac 1 vo/ship.wav
$PY tts11.py
$PY whisper_check.py
node -e "
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
(async () => { const b = await chromium.launch({ channel: 'chrome', headless: true }); const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
await p.goto('file://' + path.resolve('film.html')); await p.evaluate(() => document.fonts.ready);
for (const [k, f] of [['TIMELINE','timeline'],['EVENTS','events'],['DIEGETIC','diegetic']]) fs.writeFileSync('out/'+f+'.json', JSON.stringify(await p.evaluate((k) => window[k], k), null, 1));
await b.close(); })();"
if [ "$1" = "4k" ]; then node render.mjs 6 2 60; V=2160p; else node render.mjs 3 1 30; V=1080p; fi
$PY audio.py
python3 mix.py out/video-$V.mp4 out/two-silences-$V.mp4
python3 captions.py
node thumbnail.mjs
rm -rf out/chunks-*
echo BUILD-DONE out/two-silences-$V.mp4
