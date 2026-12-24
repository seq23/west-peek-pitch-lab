"""Patch a pinned MuseTalk checkout so that NO face-parsing or S3FD weights are ever loaded.

Her ruling (23 Dec 2026): the face-parse network (79999_iter.pth, trained on CelebAMask-HQ, non-commercial
research only) is not used anywhere. S3FD (trained on WIDER FACE) is not used either: the DWPose landmarks
that MuseTalk already computes give the face box, and the blend mask is a plain ellipse over that box.

Every replacement must match exactly the expected number of times, or the patch stops: a MuseTalk change
upstream can never be patched silently.

usage: python patch_musetalk.py <musetalk-checkout>
"""
import os
import re
import sys


def replace_exact(text, old, new, count, label):
    found = text.count(old)
    if found != count:
        sys.exit(f"PATCH FAILED {label}: expected {count} match(es), found {found}")
    return text.replace(old, new)


ELLIPSE = '''

def ellipse_mask(size, box):
    """Plain ellipse mask over the lower-face box (replaces the face-parsing network)."""
    from PIL import ImageDraw
    mask = Image.new('L', size, 0)
    bx0, by0, bx1, by1 = box
    w, h = bx1 - bx0, by1 - by0
    cx, cy = (bx0 + bx1) / 2, by0 + 0.35 * h
    rx, ry = 0.5 * w, 0.65 * h
    ImageDraw.Draw(mask).ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=255)
    return mask
'''


def patch_blending(root):
    path = os.path.join(root, 'musetalk/utils/blending.py')
    text = open(path, encoding='utf-8').read()
    text = replace_exact(
        text,
        'mask_image = face_seg(face_large, mode=mode, fp=fp)',
        'mask_image = ellipse_mask(face_large.size, (x - x_s, y - y_s, x1 - x_s, y1 - y_s))',
        2,
        'blending mask',
    )
    # the mask is now the size of the large crop already; the original resize inside face_seg is gone
    text = replace_exact(text, 'def get_crop_box(box, expand):', ELLIPSE.lstrip('\n') + '\n\ndef get_crop_box(box, expand):', 1, 'blending ellipse def')
    open(path, 'w', encoding='utf-8').write(text)


def patch_preprocessing(root):
    path = os.path.join(root, 'musetalk/utils/preprocessing.py')
    text = open(path, encoding='utf-8').read()
    text = replace_exact(text, 'from face_detection import FaceAlignment,LandmarksType\n', '', 1, 'S3FD import')
    text = replace_exact(text, 'fa = FaceAlignment(LandmarksType._2D, flip_input=False,device=device)', 'fa = None  # S3FD is not used', 1, 'S3FD init')
    # A face is assumed present in every frame; the DWPose landmark box is used. A frame whose landmark
    # box is unusable falls back to the placeholder box (0,0,0,0), which inference.py skips.
    text = replace_exact(text, 'bbox = fa.get_detections_for_batch(np.asarray(fb))', 'bbox = [(0, 0, 0, 0)]', 2, 'S3FD detect')
    open(path, 'w', encoding='utf-8').write(text)


def patch_inference(root):
    path = os.path.join(root, 'scripts/inference.py')
    text = open(path, encoding='utf-8').read()
    text = replace_exact(text, 'from musetalk.utils.face_parsing import FaceParsing\n', '', 1, 'FaceParsing import')
    pattern = re.compile(r'    if args\.version == "v15":\n        fp = FaceParsing\(.*?\n        \)\n    else:  # v1\n        fp = FaceParsing\(\)\n', re.S)
    if len(pattern.findall(text)) != 1:
        sys.exit('PATCH FAILED FaceParsing block: expected exactly one')
    text = pattern.sub('    fp = None  # no face-parsing network: plain ellipse mask (see blending.ellipse_mask)\n', text)
    # A frame with no detected face (bbox 0,0,0,0) was skipped, so the numbered frames then began after index 0 and
    # ffmpeg found no first image (run 51458276455: 13 such frames, no video). Keep the numbering: write the original frame.
    text = replace_exact(
        text,
        '                except:\n                    continue\n',
        '                except:\n                    cv2.imwrite(f"{result_img_save_path}/{str(i).zfill(8)}.png", ori_frame)\n                    continue\n',
        1, 'skipped frame keeps its number')
    open(path, 'w', encoding='utf-8').write(text)


def assert_clean(root):
    # blending.py keeps the dead face_seg() helper (its comment names FaceParsing); it is never called.
    checks = {
        'scripts/inference.py': ('FaceParsing', 'face_parsing', '79999_iter', 'resnet18'),
        'musetalk/utils/preprocessing.py': ('face_detection', 'FaceAlignment', 's3fd', 'get_detections_for_batch'),
        'musetalk/utils/blending.py': ('face_seg(face_large', '79999_iter', 'resnet18', 'import FaceParsing'),
    }
    for rel, banned_list in checks.items():
        text = open(os.path.join(root, rel), encoding='utf-8').read()
        for banned in banned_list:
            if banned in text:
                sys.exit(f'PATCH CHECK FAILED: {banned!r} still in {rel}')
    print('patched: no face-parsing or S3FD code path remains in the inference files')


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    r = sys.argv[1]
    patch_blending(r)
    patch_preprocessing(r)
    patch_inference(r)
    assert_clean(r)
