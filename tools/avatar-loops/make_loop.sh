#!/usr/bin/env bash
# One candidate loop of Scooter: animate his approved still with LivePortrait on CPU, driven by a short
# slice of a driving video, then turn it into a seamless back-and-forth loop in a 16:9 call frame.
# Usage: make_loop.sh <name> <driving.mp4> <start-seconds> <forward-seconds> <source.png> <liveportrait-dir> <out-dir>
# Output (out-dir): <name>.mp4  <name>.webm  <name>-poster.jpg  <name>-sheet.png  <name>-sizes.txt
# Both videos are kept under 1.5 MB (1,500,000 bytes): the crf is raised until they fit.
set -euo pipefail

NAME="$1"; DRIVE="$2"; START="$3"; SECS="$4"; STILL="$5"; LP="$6"; OUT="$7"
MAX_BYTES=1500000
WORK="$(mktemp -d)"
mkdir -p "$OUT"

# 1. The still, upscaled once so the paste-back frame is 512 px (the face crop LivePortrait works on is 256).
ffmpeg -v error -y -i "$STILL" -vf "scale=512:512:flags=lanczos" "$WORK/still512.png"

# 2. The driving slice: constant 25 fps, no audio.
ffmpeg -v error -y -ss "$START" -t "$SECS" -i "$DRIVE" -an -r 25 -vf "scale='min(720,iw)':-2" -c:v libx264 -crf 18 "$WORK/drive.mp4"

# 3. Animate on CPU. --flag_crop_driving_video finds the face in the driving video (the public example
# videos and Scooter's own are not framed like the still).
( cd "$LP" && python inference.py -s "$WORK/still512.png" -d "$WORK/drive.mp4" \
    --output_dir "$WORK/lp" --flag_force_cpu --no-flag-use-half-precision --flag_crop_driving_video )
# --no-flag-use-half-precision: LivePortrait's own comment on that flag (argument_config.py at the pinned commit)
# says "If black boxes appear ... set to False". FP16 on a CPU runner drew a black square over his face (run
# 51407149611, 23 Dec 2026), the same in every loop, so the loops did not move at all.
RAW="$(find "$WORK/lp" -name '*.mp4' ! -name '*_concat.mp4' | head -n 1)"
test -s "$RAW" || { echo "NAMED STOP [NO_OUTPUT] LivePortrait wrote no video"; exit 3; }

# 4. A 640x360 call frame (blurred copy of the picture behind a 360 px square), played forward then
# backward so the loop has no jump at its seam.
FRAME="scale=640:360:force_original_aspect_ratio=increase,crop=640:360,boxblur=24:4[bg];[fg]scale=360:360[fgs];[bg][fgs]overlay=(W-w)/2:0"
ffmpeg -v error -y -i "$RAW" -an \
  -filter_complex "[0:v]fps=25,split[bgsrc][fg];[bgsrc]${FRAME}[fw];[fw]split[f1][f2];[f2]reverse[rv];[f1][rv]concat=n=2:v=1[out]" \
  -map "[out]" -c:v libx264 -crf 12 -pix_fmt yuv420p "$WORK/loop-master.mp4"

# 5. Encode both formats under the size limit.
encode() { # <ext> <ffmpeg args that take a crf as $CRF>
  local ext="$1" crf
  for crf in $2; do
    if [ "$ext" = mp4 ]; then
      ffmpeg -v error -y -i "$WORK/loop-master.mp4" -an -c:v libx264 -profile:v main -pix_fmt yuv420p -preset slow -crf "$crf" -movflags +faststart "$OUT/$NAME.mp4"
    else
      ffmpeg -v error -y -i "$WORK/loop-master.mp4" -an -c:v libvpx-vp9 -b:v 0 -crf "$crf" -row-mt 1 -deadline good -pix_fmt yuv420p "$OUT/$NAME.webm"
    fi
    if [ "$(stat -c%s "$OUT/$NAME.$ext")" -le "$MAX_BYTES" ]; then return 0; fi
  done
  echo "NAMED STOP [TOO_BIG] $NAME.$ext still over $MAX_BYTES bytes at the last crf"; return 4
}
encode mp4 "26 30 34 38 42"
encode webm "34 38 42 46 50"

# 5b. A loop that is a black box or a still picture is refused, never uploaded: his face area (the middle top
# of the frame) must be lit, and the loop must have many different frames.
FACE_Y="$(ffmpeg -v error -i "$OUT/$NAME.mp4" -frames:v 1 -vf "crop=160:100:240:60,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-" -f null - | sed -n 's/.*YAVG=//p' | head -n 1)"
# Motion: mean luma difference between neighbouring frames over the head area. A still or black loop is 0.000
# (measured: the broken FP16 loop 0.000, a moving face about 0.095); encoder noise cannot fake it.
MOTION="$(ffmpeg -v error -i "$OUT/$NAME.mp4" -vf "crop=200:200:220:20,tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-" -f null - | sed -n 's/.*YAVG=//p' | awk '{ s += $1; n++ } END { if (n) printf "%.4f", s / n; else print "0" }')"
echo "$NAME face-area-luma=${FACE_Y:-unknown} motion=${MOTION:-unknown}"
awk -v y="${FACE_Y:-0}" 'BEGIN { exit !(y > 40) }' || { echo "NAMED STOP [BLACK_FACE] $NAME face area luma ${FACE_Y:-unknown} is not above 40"; exit 5; }
awk -v m="${MOTION:-0}" 'BEGIN { exit !(m > 0.03) }' || { echo "NAMED STOP [STILL_LOOP] $NAME motion ${MOTION:-unknown} is not above 0.03"; exit 6; }

# 6. Poster (first frame) and a contact sheet: the still, then eight frames of the loop.
ffmpeg -v error -y -i "$OUT/$NAME.mp4" -frames:v 1 -q:v 3 "$OUT/$NAME-poster.jpg"
ffmpeg -v error -y -i "$OUT/$NAME.mp4" -vf "fps=1/1.1,scale=240:-1,tile=4x3" -frames:v 1 "$OUT/$NAME-sheet.png"
DUR="$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$OUT/$NAME.mp4")"
{
  echo "$NAME seconds=$DUR"
  echo "mp4 bytes=$(stat -c%s "$OUT/$NAME.mp4")"
  echo "webm bytes=$(stat -c%s "$OUT/$NAME.webm")"
} | tee "$OUT/$NAME-sizes.txt"
