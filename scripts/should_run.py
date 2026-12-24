"""Decide whether this pipeline run should publish an update.

GitHub only starts some scheduled runs, and often late, so a fixed timetable
isn't reliable. Instead, each run looks at how many updates were already
published today (IST) and decides:

  - no update yet today            -> yes (guarantees at least one a day)
  - today's target already reached -> no
  - last update under 90 min ago   -> no (spreads updates out)
  - otherwise                      -> yes, with some randomness

Today's target (1-6, usually 2-4) is seeded by the date, so all runs agree.
Prints "yes" or "no". A manual "Run workflow" click always gets "yes".
"""
import hashlib
import os
import random
import subprocess
import sys
from datetime import datetime, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))
COUNTS = [1, 2, 3, 4, 5, 6]
WEIGHTS = [8, 22, 28, 22, 13, 7]
MIN_GAP_MINUTES = 90
CHANCE = 0.7


def target_for(day: str, salt: str) -> int:
    seed = int(hashlib.sha256(f"{salt}:{day}".encode()).hexdigest(), 16)
    return random.Random(seed).choices(COUNTS, WEIGHTS)[0]


def updates_today(now: datetime) -> list[datetime]:
    """Times of today's 'News update' commits, from git history."""
    midnight = now.replace(hour=0, minute=0, second=0, microsecond=0)
    out = subprocess.run(
        ["git", "log", f"--since={midnight.isoformat()}", "--grep=^News update", "--format=%cI"],
        capture_output=True, text=True, check=False).stdout
    return [datetime.fromisoformat(line.strip()) for line in out.splitlines() if line.strip()]


def decide(now: datetime, done: list[datetime], target: int, roll: float) -> bool:
    if not done:
        return True
    if len(done) >= target:
        return False
    if (now - max(done)).total_seconds() < MIN_GAP_MINUTES * 60:
        return False
    return roll < CHANCE


def main() -> None:
    if os.environ.get("GITHUB_EVENT_NAME", "") != "schedule":
        print("yes")
        return
    now = datetime.now(IST)
    done = updates_today(now)
    target = target_for(now.strftime("%Y-%m-%d"), os.environ.get("GITHUB_REPOSITORY", "aividya"))
    ok = decide(now, done, target, random.random())
    print(f"[schedule] {len(done)} updates today, target {target} -> {'yes' if ok else 'no'}", file=sys.stderr)
    print("yes" if ok else "no")


if __name__ == "__main__":
    main()
