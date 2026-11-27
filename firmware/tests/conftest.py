"""Run the firmware on desktop CPython with mocked hardware."""

import os
import sys

FW = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.dirname(FW)
for p in (os.path.join(FW, "lib"), FW, os.path.join(ROOT, "shared", "tests")):
    if p not in sys.path:
        sys.path.insert(0, p)
