"""Offline classroom simulator. No wallet, signing, RPC, keys or funds."""
import argparse
from dataclasses import asdict, dataclass
from decimal import Decimal, InvalidOperation
import hashlib
import json
import math
from pathlib import Path

class InvalidRecord(ValueError):
    pass

def amount(value):
    try:
        x = Decimal(value)
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise InvalidRecord("Invalid amount") from exc
    if not x.is_finite() or x <= 0:
        raise InvalidRecord("Amount must be positive and finite")
    return x

def unit(x):
    if isinstance(x, bool) or not isinstance(x, (int, float)) or not math.isfinite(x) or not 0 <= x <= 1:
        raise InvalidRecord("Scores must be between 0 and 1")
    return x

def token(x):
    if not isinstance(x, str) or not x.isascii() or not x.replace("_", "").isalnum():
        raise InvalidRecord("Invalid classroom identifier")
    return x

def fingerprint(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()).hexdigest()

@dataclass(frozen=True)
class Decision:
    verdict: str
    score: float
    reasons: tuple
    fingerprint: str

def verify(intent, effect, rule_signal=0.0, simulation_signal=0.0, anomaly_signal=0.0):
    """Inputs describe already-decoded synthetic effects; scores are simulated inputs."""
    recipient = token(intent["recipient"])
    asset = token(intent["asset"])
    cap = amount(intent["cap"])
    actual_recipient = token(effect["recipient"])
    actual_asset = token(effect["asset"])
    actual_amount = amount(effect["amount"])
    signals = list(map(unit, (rule_signal, simulation_signal, anomaly_signal)))
    score = sum(s*w for s,w in zip(signals,(0.4,0.2,0.4)))
    tag = fingerprint({"intent": {"recipient": recipient, "asset": asset, "cap": str(cap.normalize())},
                       "effect": {"recipient": actual_recipient, "asset": actual_asset,
                                  "amount": str(actual_amount.normalize())},
                       "signals": signals, "policy_version": 1})
    reasons = tuple(label for failed,label in (
        (recipient != actual_recipient,"Recipient is outside declared intent"),
        (asset != actual_asset,"Asset is outside declared intent"),
        (score >= 0.75,"Combined risk reached the block threshold"),
    ) if failed)
    if reasons:
        return Decision("BLOCK",round(score,3),reasons,tag)
    if actual_amount > cap:
        return Decision("STEP-UP",round(score,3),("Declared amount cap exceeded",),tag)
    if score >= 0.55:
        return Decision("STEP-UP",round(score,3),("Combined risk requires extra confirmation",),tag)
    return Decision("ALLOW",round(score,3),("Declared constraints matched and simulated risk stayed below threshold",),tag)

def run_cases(source):
    rows=[]
    for row in json.loads(source.read_text(encoding="utf-8")):
        d=verify(row["intent"],row["effect"],*row.get("scores",(0,0,0)))
        rows.append(dict(id=row["id"],title=row["title"],expected=row["expected"],**asdict(d)))
    return rows

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--cases",type=Path,default=Path(__file__).with_name("demo_cases.json"))
    p.add_argument("--json-output",type=Path)
    a=p.parse_args()
    rows=run_cases(a.cases)
    for r in rows:
        print(f"{r['id']} | {r['title']}: {r['verdict']} (risk {r['score']:.3f})")
        print("  " + "; ".join(r["reasons"]))
    correct=sum(r["verdict"]==r["expected"] for r in rows)
    print(f"\nScenario checks: {correct}/{len(rows)} matched expected verdicts.")
    if a.json_output:
        a.json_output.write_text(json.dumps(rows,indent=2)+"\n",encoding="utf-8")
    raise SystemExit(0 if correct==len(rows) else 1)

if __name__=="__main__":
    main()

