"""
Builds the Colour Wars browser version with pygbag into public/games/colour-wars/, where compiiile serves it
at /games/colour-wars/ (linked from colour-wars/README.md).

    pip install -r apps/colour-wars/requirements-web.txt
    python apps/colour-wars/build_web.py           # build only (the deploy workflow runs this)
    python apps/colour-wars/build_web.py --serve   # build and serve on http://localhost:8000 to test

Online play while testing locally: run `npx wrangler dev` in apps/colour-wars/relay and open
http://localhost:8000/?relay=ws://localhost:8787
"""
from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
STAGE = HERE / ".build" / "colour-wars"
OUTPUT = HERE.parent.parent / "public" / "games" / "colour-wars"  # site root is two levels up


def stage() -> None:
    if STAGE.exists():
        shutil.rmtree(STAGE)
    shutil.copytree(HERE / "game", STAGE, ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--serve", action="store_true", help="serve on http://localhost:8000 after building")
    args = parser.parse_args()

    stage()
    command = [sys.executable, "-m", "pygbag", "--title", "Colour Wars", "--ume_block", "0"]
    subprocess.run([*command, "--build", str(STAGE)], check=True)

    if OUTPUT.exists():
        shutil.rmtree(OUTPUT)
    shutil.copytree(STAGE / "build" / "web", OUTPUT)
    print(f"\nBrowser build copied to {OUTPUT}")

    if args.serve:
        subprocess.run([*command, str(STAGE)], check=True)


if __name__ == "__main__":
    main()
