# Where Scooter's video clips live

Owner ruling, 24 Dec 2026: "yes drive and clf is where they should live then not on my mac but somewhere other than clf"

## The rule

1. **Cloudflare is the live copy.** Bucket `pitch-lab-clips` (binding `PL_CLIPS`), files at `clips/<id>.mp4`.
   The site plays them at `https://pitch.joinwestpeek.com/api/avatar/clip/<id>`.
2. **Google Drive is the second copy:** `Marketing Videos/Pitch Lab/Scooter blue vest clips`.
3. **No finished clips on the Mac, and none in this repo** (it is public).
4. **Any new or changed clip goes to BOTH places.** Check that both match the file before the Mac copy goes.

## What else is in the bucket

| Key | Second copy in Drive | Why |
| - | - | - |
| `clips/<id>.mp4` (12 blue vest clips, medium look) | `Pitch Lab/Scooter blue vest clips` | the live clips |
| `loops/listen.*`, `loops/talk.*`, `loops/poster.jpg` | `Pitch Lab/Call window loops` | the call window's idle loops and poster |
| `internal/musetalk-sample.mp4` | none | internal licence test only, not shown on the site |

Cached voice audio can be made again from the voice clone, so it gets no Drive copy unless the owner asks.
The original recording (`IMG_3446.MOV`) is in Drive and matches the Mac file checksum for checksum (checked 24 Dec 2026).

## Publishing a clip

The render scripts live outside this repo, in the operator's clip workspace. They render into a temp folder,
then hand each finished clip to `publish-clip.sh <file> <id> [--replace]`, which:

1. refuses to overwrite a clip that is already live unless `--replace` is passed (a changed clip);
2. uploads it to the bucket at `clips/<id>.mp4` and to the Drive folder above;
3. downloads both copies back and compares their MD5 with the file, and stops (keeping the file) if either differs;
4. checks the live route answers, and only then removes the local copy.

The batch script skips any clip that already answers on the live route, so a re-run never pays HeyGen to render again.
Never delete anything from the bucket.
