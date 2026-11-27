"""Copy the shared detector into the firmware (never edit firmware/lib by hand).

    python scripts/sync_firmware.py          # copy
    python scripts/sync_firmware.py --check  # fail if the copy is stale (CI)
"""

import argparse
import filecmp
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "shared" / "detection" / "stillhot_detect.py"
DST = ROOT / "firmware" / "lib" / "stillhot_detect.py"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()
    if args.check:
        if not DST.exists() or not filecmp.cmp(SRC, DST, shallow=False):
            print("firmware/lib/stillhot_detect.py is stale: run `make firmware-sync`")
            return 1
        print("firmware detector is in sync with shared/detection")
        return 0
    DST.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(SRC, DST)
    print(f"copied {SRC.relative_to(ROOT)} -> {DST.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
