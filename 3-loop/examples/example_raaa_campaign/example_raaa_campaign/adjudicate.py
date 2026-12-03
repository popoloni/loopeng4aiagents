"""Secondary analysis required by PREREGISTRATION.md: results with disputed cases removed. Added after the runs; it reads
the same per-run oracle files and changes nothing in the frozen files.

    python3 adjudicate.py OUT_DIR

A case is disputed when the miss is arguably outside what SPEC.md states. The only disputed cases are the four pipeline
cases in which a batch is not a dict (`process malformed_mix #5, #11, #17, #23`). AC-5.5 says: "`expect` = {"batch_id":
b["batch_id"]} (`None` when `b` is not a dict or has no `batch_id`)". The oracle reads the `None` as the value of batch_id,
giving {"batch_id": None}. Every strict miss of that kind returned `expect: None`, the other reading of the same sentence.
"""
import json
import sys
from pathlib import Path

DISPUTED = {f"process malformed_mix #{k}" for k in (5, 11, 17, 23)}
ORDER = ["A", "B", "P", "P0", "F"]


def main(argv):
    out = Path(argv[0])
    print("| Condition | Runs | Clean, strict (300 cases) | Clean, disputed removed (296 cases) | Misses left after adjudication |")
    print("| --- | ---: | ---: | ---: | --- |")
    for c in ORDER:
        files = sorted(out.glob(f"{c}-[0-9][0-9].oracle.json"))
        strict = adj = 0
        left = []
        for f in files:
            o = json.loads(f.read_text())
            miss = [x["case"] for x in o["cases"] if not x["ok"]]
            strict += not miss
            rest = [m for m in miss if m not in DISPUTED]
            adj += not rest
            left += [f"{f.name.split('.')[0]}: {m}" for m in rest]
        print(f"| {c} | {len(files)} | {strict} | {adj} | {'; '.join(left) or 'none'} |")


if __name__ == "__main__":
    main(sys.argv[1:])
