#!/bin/sh
# Re-cuts the home hero from the client's film (Manga field, 70 s, 4K, from Hanoch's Drive, 15 Dec 2026).
# Usage: sh src/tools/video.sh /path/to/film.mov   The whole film, muted, in three framings (H.264).
set -e
SRC="$1"; OUT="$(dirname "$0")/../../public/assets/video"
ffmpeg -v error -y -i "$SRC" -map 0:v:0 -an -vf "scale=1600:900:flags=lanczos,fps=25,format=yuv420p" -c:v libx264 -preset veryslow -crf 33 -movflags +faststart "$OUT/hero-wide.mp4"
ffmpeg -v error -y -i "$SRC" -map 0:v:0 -an -vf "scale=1280:720:flags=lanczos,fps=25,format=yuv420p" -c:v libx264 -preset veryslow -crf 32 -movflags +faststart "$OUT/hero-720.mp4"
ffmpeg -v error -y -i "$SRC" -map 0:v:0 -an -vf "crop=1620:2160:1110:0,scale=720:960:flags=lanczos,fps=25,format=yuv420p" -c:v libx264 -preset veryslow -crf 31 -movflags +faststart "$OUT/hero-portrait.mp4"
# posters: first frame of each clip -> media-src; then run: python3 src/tools/images.py
ffmpeg -v error -y -i "$OUT/hero-wide.mp4" -frames:v 1 "$(dirname "$0")/../../media-src/hero-frame.png"
ffmpeg -v error -y -i "$OUT/hero-portrait.mp4" -frames:v 1 "$(dirname "$0")/../../media-src/hero-portrait-frame.png"
echo "videos written to $OUT"
