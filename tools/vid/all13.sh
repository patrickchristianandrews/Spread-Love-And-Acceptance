#!/bin/bash
# all 13 videos with the new mouths: 8 episodes, trailer, Pal Cam TV, Season 1 file, teaser, music video
cd /tmp/mk
bash faces.sh
P=/home/user/Spread-Love-And-Acceptance/assets/js/pups.js
ok() { ffprobe -v error -show_entries format=duration -of csv=p=0 "$1" >/dev/null 2>&1; }
ok clip/teaser-drawn.mp4 && [ clip/teaser-drawn.mp4 -nt $P ] || { echo "== teaser $(date +%T)"; node frames.js teaser clip/teaser-drawn.mp4 2>&1 | tail -1; }
ok clip/music-drawn.mp4 && [ clip/music-drawn.mp4 -nt $P ] || { echo "== music $(date +%T)"; node frames.js music clip/music-drawn.mp4 2>&1 | tail -1; }
echo ALL13DONE $(date +%T)
