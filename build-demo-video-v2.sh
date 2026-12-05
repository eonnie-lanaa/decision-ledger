#!/bin/bash
# Build demo-video-v2.mp4 from Farhan's phone recording (salvage edit).
# Source: 1080x2460 portrait HEVC, 310.93s. Output: 1920x1080 landscape.
set -euo pipefail
SRC=/home/hatch/workspace/user/media_library/video/b7/b7301e5fdea46ebe7dbec63cdc536a36715b1027211f52a7f5f6618581e8b8d5.mp4
NAR=/home/hatch/workspace/codegeist/decision-ledger/narration
OUT=/home/hatch/workspace/codegeist/decision-ledger
TMP=/tmp/cg-edit

# Trim scene-3 narration to sentences 1-2 (0-10.0s, cut inside the 9.34-9.99s silence).
# Drops sentence 3 (review flags) and sentence 4 (outcome review) — not shown on screen.
ffmpeg -hide_banner -loglevel error -i "$NAR/scene-3.mp3" -t 10.0 -c:a libmp3lame -q:a 3 "$TMP/scene-3-trim.mp3" -y

# Render one 1920x1080 pillarbox clip per segment.
# Crop 1080:2110:0:290 removes phone status bar + Muse "Cloud browser" header.
render() {
  local name="$1" start="$2" dur="$3"
  ffmpeg -hide_banner -loglevel error -ss "$start" -t "$dur" -i "$SRC" \
    -filter_complex "[0:v]crop=1080:2110:0:290,split[a][b];[a]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,gblur=sigma=30[bg];[b]scale=-2:1080[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,format=yuv420p,fps=30[v]" \
    -map "[v]" -c:v libx264 -preset medium -crf 18 -an "$TMP/$name.mp4" -y
}
render seg1_board   30.5 5.5    # B: project board (clean; "More" menu opens ~37s)
render seg2_dld1    5.0  8.5    # A: DLD-1 issue + Decision Ledger panel
render seg3_ledger  51.0 11.0   # C: project ledger page (rendered 51-62s)
render seg4_search  69.5 3.5    # D: Confluence search results
render seg5_macro   84.0 7.5    # E: Confluence macro table (Rovo panel opens ~92s)
render seg6_rovo    142.0 10.0  # F: Rovo home, silent (no question/answer on screen)
render seg7_close   164.0 12.0  # G: DLD-1 again, closing frame

# Concat + mix narration.
# Timeline: seg1 [0,5.5) seg2 [5.5,14) seg3 [14,25) seg4 [25,28.5) seg5 [28.5,36) seg6 [36,46) seg7 [46,58)
# Audio: scene-1 full @0.3s | scene-3 trimmed @14.2s | scene-4 full @25.2s | scene-6 full @46.2s
# scene-2 DROPPED (describes recording/filling/saving a decision — not on screen).
# scene-5 DROPPED (describes Rovo answering with citations — no question was ever typed).
printf "file '%s/seg1_board.mp4'\nfile '%s/seg2_dld1.mp4'\nfile '%s/seg3_ledger.mp4'\nfile '%s/seg4_search.mp4'\nfile '%s/seg5_macro.mp4'\nfile '%s/seg6_rovo.mp4'\nfile '%s/seg7_close.mp4'\n" "$TMP" "$TMP" "$TMP" "$TMP" "$TMP" "$TMP" "$TMP" > "$TMP/concat.txt"

ffmpeg -hide_banner -loglevel error -f concat -safe 0 -i "$TMP/concat.txt" \
  -i "$NAR/scene-1.mp3" -i "$TMP/scene-3-trim.mp3" -i "$NAR/scene-4.mp3" -i "$NAR/scene-6.mp3" \
  -filter_complex "[1:a]adelay=300|300[a1];[2:a]adelay=14200|14200[a2];[3:a]adelay=25200|25200[a3];[4:a]adelay=46200|46200[a4];[a1][a2][a3][a4]amix=inputs=4:normalize=0[aout]" \
  -map 0:v -map "[aout]" -c:v libx264 -preset medium -crf 20 -c:a aac -b:a 160k -movflags +faststart "$OUT/demo-video-v2.mp4" -y

echo "=== segments ==="
for f in seg1_board seg2_dld1 seg3_ledger seg4_search seg5_macro seg6_rovo seg7_close; do
  ffprobe -hide_banner -loglevel error -show_entries format=duration -of csv=p=0 "$TMP/$f.mp4"
done
echo "=== output ==="
ffprobe -hide_banner -show_entries stream=codec_name,width,height,duration -show_entries format=duration,size -of default=noprint_wrappers=1 "$OUT/demo-video-v2.mp4"
ls -la "$OUT/demo-video-v2.mp4"
