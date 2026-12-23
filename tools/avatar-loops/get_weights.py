"""Download only the LivePortrait weights a human face needs (not the animal or X-Pose files).

Source: https://huggingface.co/KlingTeam/LivePortrait (huggingface_hub snapshot_download).
Usage: python get_weights.py <liveportrait-dir>
"""
import sys
from pathlib import Path

from huggingface_hub import snapshot_download

target = Path(sys.argv[1]) / "pretrained_weights"
snapshot_download(
    repo_id="KlingTeam/LivePortrait",
    local_dir=str(target),
    allow_patterns=["liveportrait/*", "insightface/*"],
)
needed = [
    "liveportrait/base_models/appearance_feature_extractor.pth",
    "liveportrait/base_models/motion_extractor.pth",
    "liveportrait/base_models/spade_generator.pth",
    "liveportrait/base_models/warping_module.pth",
    "liveportrait/retargeting_models/stitching_retargeting_module.pth",
]
missing = [name for name in needed if not (target / name).is_file()]
if missing:
    print("NAMED STOP [WEIGHTS_MISSING]", missing)
    sys.exit(3)
print("weights ok:", len(needed), "files plus insightface")
