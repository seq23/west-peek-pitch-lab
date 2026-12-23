"""Download the MuseTalk weights listed in weights.json, each at a pinned Hugging Face revision, and
refuse any file whose sha256 or size differs. Run by .github/workflows/musetalk-sample.yml only (never
on a Mac). A file already in the cache directory is re-verified, never trusted.

usage: python fetch_weights.py <weights.json> <models-dir>
"""
import hashlib
import json
import os
import sys
import urllib.request


def sha256_of(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def main(manifest_path, models_dir):
    with open(manifest_path) as f:
        manifest = json.load(f)
    banned = manifest["neverFetch"]
    for entry in manifest["files"]:
        for name in banned:
            if entry["dest"].endswith(name) or entry["path"].endswith(name):
                sys.exit(f"REFUSED: {entry['dest']} is on the never-fetch list ({name})")
        dest = os.path.join(models_dir, entry["dest"])
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        if os.path.isfile(dest) and os.path.getsize(dest) == entry["bytes"] and sha256_of(dest) == entry["sha256"]:
            print(f"cached ok {entry['dest']}")
            continue
        url = f"https://huggingface.co/{entry['hf']}/resolve/{entry['revision']}/{entry['path']}"
        print(f"fetch {url}")
        tmp = dest + ".part"
        urllib.request.urlretrieve(url, tmp)
        if os.path.getsize(tmp) != entry["bytes"]:
            os.remove(tmp)
            sys.exit(f"SIZE MISMATCH {entry['dest']}")
        got = sha256_of(tmp)
        if got != entry["sha256"]:
            os.remove(tmp)
            sys.exit(f"SHA256 MISMATCH {entry['dest']}: expected {entry['sha256']} got {got}")
        os.replace(tmp, dest)
        print(f"verified {entry['dest']} {got}")
    for name in banned:
        for root, _dirs, files in os.walk(models_dir):
            if os.path.basename(name) in files:
                sys.exit(f"REFUSED: banned file {name} is present under {models_dir}")
    print("all weights verified")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
