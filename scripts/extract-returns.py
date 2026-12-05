"""Regenerate client/src/engine/historicalReturns.ts from Damodaran's histretSP.xls.

Usage: pip install xlrd && python scripts/extract-returns.py path/to/histretSP.xls
Source: https://pages.stern.nyu.edu/~adamodar/pc/datasets/histretSP.xls
"""
import datetime, hashlib, json, sys
import xlrd

path = sys.argv[1]
sha = hashlib.sha256(open(path, "rb").read()).hexdigest()
wb = xlrd.open_workbook(path)
sh = wb.sheet_by_name("Nominal vs Real Data")
rows = []
for r in range(1, sh.nrows):
    y = sh.cell_value(r, 0)
    if not isinstance(y, float) or y < 1900:
        continue
    vals = [sh.cell_value(r, c) for c in range(1, 5)]  # S&P 500, T-bill, T-bond, inflation
    if any(v == "" for v in vals):
        raise SystemExit(f"gap in {y}")
    rows.append([int(y)] + [round(float(v), 8) for v in vals])
years = [r[0] for r in rows]
assert years == list(range(years[0], years[-1] + 1)), "years must be contiguous"
print(f"{len(rows)} years {years[0]}-{years[-1]}, sha256 {sha}")
print(json.dumps(rows[:2]), "...", json.dumps(rows[-1]))
print("Paste into historicalReturns.ts, updating the header's download date", datetime.date.today(), "and hash.")
