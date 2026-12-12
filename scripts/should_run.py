"""Decide whether this hourly run should make a commit.

The workflow wakes up once an hour between about 08:00 and 23:00 IST (16 slots).
Each day gets its own random plan: a random number of commits (1-6, usually 2-4)
spread over random hours. The plan is seeded by the date, so every run on the
same day agrees on it without storing any state.

Prints "yes" or "no". A manual "Run workflow" click always gets "yes".
"""
import hashlib
import os
import random
from datetime import datetime, timezone

FIRST_UTC_HOUR = 2   # must match the cron hours in update-news.yml (2-17 UTC)
LAST_UTC_HOUR = 17
CRON_MINUTE = 23     # must match the cron minute
AFTERNOON_UTC_HOUR = 7

# How many commits a day, and how likely each count is.
COUNTS = [1, 2, 3, 4, 5, 6]
WEIGHTS = [8, 22, 28, 22, 13, 7]


def plan_for(day: str, salt: str) -> list[int]:
    seed = int(hashlib.sha256(f"{salt}:{day}".encode()).hexdigest(), 16)
    rng = random.Random(seed)
    k = rng.choices(COUNTS, WEIGHTS)[0]
    hours = sorted(rng.sample(range(FIRST_UTC_HOUR, LAST_UTC_HOUR + 1), k))
    # Make sure at least one run is after 12:30 IST (07 UTC) so the daily briefing gets written.
    if hours[-1] < AFTERNOON_UTC_HOUR:
        hours[-1] = rng.randint(AFTERNOON_UTC_HOUR, LAST_UTC_HOUR)
    return sorted(set(hours))


def main() -> None:
    if os.environ.get("GITHUB_EVENT_NAME", "") != "schedule":
        print("yes")
        return
    now = datetime.now(timezone.utc)
    # GitHub often starts runs late; a run that starts before :23 belongs to the previous hour's slot.
    slot = now.hour if now.minute >= CRON_MINUTE else now.hour - 1
    salt = os.environ.get("GITHUB_REPOSITORY", "aividya")
    print("yes" if slot in plan_for(now.strftime("%Y-%m-%d"), salt) else "no")


if __name__ == "__main__":
    main()
