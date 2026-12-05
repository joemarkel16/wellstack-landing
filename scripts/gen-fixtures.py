"""Build test fixtures from independent sources. Re-run to regenerate; outputs are committed.

  python scripts/gen-fixtures.py <cryptography_vectors dir> <rfc7914.txt>

Sources
  * cryptography_vectors (PyPI) — verbatim copies of RFC 5869 Appendix A, RFC 6070,
    and NIST CAVP gcmEncryptExtIV256.rsp / gcmDecrypt256.rsp.
  * RFC 7914 §11 — PBKDF2-HMAC-SHA-256 vectors (parsed from the RFC text).
  * Python hashlib.pbkdf2_hmac — independent implementation for random PBKDF2-SHA256 cases.
  * numpy-financial — independent reference for FV, PMT and NPER.
"""
import hashlib, json, os, random, re, sys
import numpy_financial as npf

vec, rfc7914 = sys.argv[1], sys.argv[2]
out = os.path.join(os.path.dirname(__file__), "..", "client", "test-vectors")
random.seed(20261205)

def kv_blocks(path):
    """Records start at each COUNT line (blank lines may occur inside a record)."""
    block = {}
    for line in open(path):
        line = line.strip()
        if not line or line.startswith("#") or line.startswith("["):
            continue
        k, _, v = [x.strip() for x in line.partition("=")]
        if k == "COUNT" and block:
            yield block
            block = {}
        block[k] = v
    if block: yield block

# --- HKDF (RFC 5869 A.1–A.3, SHA-256)
hkdf = [b for b in kv_blocks(f"{vec}/KDF/rfc-5869-HKDF-SHA256.txt") if "OKM" in b]
hkdf = [{"ikm": b["IKM"], "salt": b.get("salt", ""), "info": b.get("info", ""), "length": int(b["L"]), "okm": b["OKM"]} for b in hkdf]

# --- PBKDF2-SHA1 (RFC 6070); the 16,777,216-iteration case is skipped for test speed
p6070 = []
for b in kv_blocks(f"{vec}/KDF/rfc-6070-PBKDF2-SHA1.txt"):
    if "DERIVED_KEY" in b and int(b["ITERATIONS"]) <= 4096:
        unesc = lambda x: x.replace("\\0", "\0").encode()  # file writes NUL as \0 (RFC 6070 case 5)
        p6070.append({"password": unesc(b["PASSWORD"]).hex(), "salt": unesc(b["SALT"]).hex(),
                      "iterations": int(b["ITERATIONS"]), "length": int(b["LENGTH"]), "dk": b["DERIVED_KEY"]})
# Check what the parser read against hashlib, so a parsing bug can't hide.
for v in p6070:
    assert hashlib.pbkdf2_hmac("sha1", bytes.fromhex(v["password"]), bytes.fromhex(v["salt"]), v["iterations"], v["length"]).hex() == v["dk"]

# --- PBKDF2-SHA256 (RFC 7914 §11)
txt = open(rfc7914).read()
sec = txt[txt.index("11.  Test Vectors for PBKDF2"):txt.index("\n12.  ")]
p7914 = []
for m in re.finditer(r'P="([^"]*)", S="([^"]*)",\s*c=(\d+), dkLen=(\d+)\) =\s*((?:[0-9a-f]{2}\s+)+)', sec):
    p7914.append({"password": m.group(1).encode().hex(), "salt": m.group(2).encode().hex(), "iterations": int(m.group(3)),
                  "length": int(m.group(4)), "dk": re.sub(r"\s", "", m.group(5))})
assert len(p7914) == 2, p7914

# --- PBKDF2-SHA256 differential vs hashlib (incl. non-ASCII, empty salt edge excluded: WebCrypto allows it)
pdiff = []
for i in range(12):
    pw = "".join(random.choice("abcXYZ019 !é✓") for _ in range(random.randint(1, 40))).encode()
    salt = os.urandom(random.choice([16, 17, 32]))
    it = random.choice([1, 2, 1000, 4096])
    n = random.choice([16, 32, 64])
    pdiff.append({"password": pw.hex(), "salt": salt.hex(), "iterations": it, "length": n,
                  "dk": hashlib.pbkdf2_hmac("sha256", pw, salt, it, n).hex()})

# --- AES-256-GCM, NIST CAVP, 96-bit IVs only (what WellStack uses)
def cavp(path):
    params, rows = {}, []
    for line in open(path):
        line = line.strip()
        m = re.match(r"\[(\w+) = (\d+)\]", line)
        if m:
            params[m.group(1)] = int(m.group(2)); continue
        if line.startswith("Count"):
            cur = {"Taglen": params["Taglen"], "IVlen": params["IVlen"]}; rows.append(cur); continue
        if line == "FAIL":
            rows[-1]["FAIL"] = True; continue
        if "=" in line and rows:
            k, v = [x.strip() for x in line.split("=", 1)]
            rows[-1][k] = v
    return [r for r in rows if r["IVlen"] == 96]
enc = [{"key": r["Key"], "iv": r["IV"], "pt": r["PT"], "aad": r["AAD"], "ct": r["CT"], "tag": r["Tag"], "tagLength": r["Taglen"]}
       for r in cavp(f"{vec}/ciphers/AES/GCM/gcmEncryptExtIV256.rsp")]
dec = [{"key": r["Key"], "iv": r["IV"], "aad": r["AAD"], "ct": r["CT"], "tag": r["Tag"], "tagLength": r["Taglen"],
        "pt": r.get("PT"), "fail": bool(r.get("FAIL"))} for r in cavp(f"{vec}/ciphers/AES/GCM/gcmDecrypt256.rsp")]
# Keep the file small: every tag length and data shape, Count 0–2 of each group.
def thin(rows):
    seen = {}
    keep = []
    for r in rows:
        k = (r["tagLength"], len(r.get("pt") or r["ct"]), len(r["aad"]))
        seen[k] = seen.get(k, 0) + 1
        if seen[k] <= 3: keep.append(r)
    return keep
enc, dec = thin(enc), thin(dec)

json.dump({"source": "cryptography_vectors: RFC 5869 A.1-A.3, RFC 6070, NIST CAVP GCM (IVlen=96); RFC 7914 §11; hashlib",
           "hkdfSha256": hkdf, "pbkdf2Sha1": p6070, "pbkdf2Sha256": p7914, "pbkdf2Sha256Differential": pdiff,
           "gcmEncrypt": enc, "gcmDecrypt": dec},
          open(f"{out}/crypto.json", "w"), indent=0)

# --- numpy-financial references for the planning math
fin = {"fv": [], "pmt": [], "loans": []}
for _ in range(150):
    rate = random.choice([0, round(random.uniform(-0.03, 0.12), 4)])
    years = random.randint(1, 45)
    present = round(random.uniform(0, 500000), 2)
    monthly = round(random.uniform(0, 5000), 2)
    n = years * 12
    fin["fv"].append({"present": present, "monthly": monthly, "rate": rate, "years": years,
                      "fv": float(npf.fv(rate / 12, n, -monthly, -present))})
    target = present + round(random.uniform(0, 3_000_000), 2)
    # npf.pmt returns the deposit as a negative cash flow; the saving needed is its negation.
    pmt = -float(npf.pmt(rate / 12, n, -present, target)) if rate else (target - present) / n
    fin["pmt"].append({"present": present, "target": target, "rate": rate, "years": years, "pmt": max(0.0, pmt)})
for _ in range(150):
    apr = round(random.uniform(0, 30), 2)
    bal = round(random.uniform(100, 60000), 2)
    r = apr / 1200
    min_amort = bal * r * 1.05 + 5  # always amortizing
    pay = round(random.uniform(min_amort, max(min_amort * 6, bal / 6)), 2)
    nper = float(npf.nper(r, -pay, bal)) if r else bal / pay
    months = int(-(-nper // 1)) if abs(nper - round(nper)) > 1e-9 else int(round(nper))
    # Interest = everything paid minus principal. The last payment clears the balance left after
    # months-1 full payments plus one month of interest (closed form via npf.fv).
    remaining = -float(npf.fv(r, months - 1, -pay, bal)) if months > 1 else bal
    last = remaining * (1 + r)
    interest = pay * (months - 1) + last - bal
    fin["loans"].append({"balance": bal, "apr": apr, "payment": pay, "months": months, "totalInterest": interest})
json.dump({"source": "numpy-financial " + npf.__version__, **fin}, open(f"{out}/finance.json", "w"), indent=0)
print("hkdf", len(hkdf), "p6070", len(p6070), "p7914", len(p7914), "gcm enc/dec", len(enc), len(dec), "fin", {k: len(v) for k, v in fin.items()})
