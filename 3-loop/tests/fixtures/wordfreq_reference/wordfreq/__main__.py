import argparse
import json
import sys

from . import top


def main(argv=None):
    ap = argparse.ArgumentParser(prog="wordfreq")
    ap.add_argument("--top", type=int, default=10)
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--ignore", action="append", default=[])
    ap.add_argument("file")
    a = ap.parse_args(argv)
    try:
        text = sys.stdin.read() if a.file == "-" else open(a.file, encoding="utf-8").read()
    except OSError:
        print(f"wordfreq: cannot read {a.file}", file=sys.stderr)
        return 2
    rows = top(text, a.top, ignore=a.ignore)
    if a.json:
        print(json.dumps([{"word": w, "count": c} for w, c in rows]))
    else:
        for w, c in rows:
            print(f"{w}\t{c}")
    return 0


sys.exit(main())
