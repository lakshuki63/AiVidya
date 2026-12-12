"""Story clustering and trend history for AiVidya. Standard library only."""
from __future__ import annotations

import json
import re
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

IST = timezone(timedelta(hours=5, minutes=30))

STOP = set("""a an the and or but of to in on for with from by at as is are was were be been being this that these
those it its into over under about after before new how why what when who which you your we our they their can will
just more most than via vs not no yes up out off now today says say said make makes made get gets using use uses based
towards toward per one two three ai""".split())
WORD = re.compile(r"[a-z0-9][a-z0-9\-\.]*[a-z0-9]|[a-z0-9]")


def keywords(text: str) -> set[str]:
    words = WORD.findall(text.lower())
    out = set()
    for w in words:
        if w in STOP or len(w) < 3:
            continue
        out.add(w[:-1] if w.endswith("s") and len(w) > 4 else w)  # crude singular
    return out


def cluster(articles: list[dict], window_hours: int = 72) -> list[dict]:
    """Group stories about the same news from different sources.

    Each article gets:
      cluster: id shared by all copies of the same story (the lead's URL)
      lead:    True for the one card that represents the group
      also:    (lead only) other sources covering it: [{source, url}]
    Articles must be sorted newest first. Research papers are never merged.
    """
    kw = [keywords(a["title"]) for a in articles]
    kw_full = [keywords(a["title"] + " " + a.get("summary", "")) for a in articles]
    times = [datetime.fromisoformat(a["published"]) if a.get("published") else None for a in articles]
    lead_of = list(range(len(articles)))
    for i, a in enumerate(articles):
        if a.get("category") == "Papers":
            continue
        for j in range(i):  # compare with newer stories that are still leads
            b = articles[j]
            if lead_of[j] != j or b.get("category") == "Papers":
                continue
            if times[i] and times[j] and abs((times[j] - times[i]).total_seconds()) > window_hours * 3600:
                continue
            shared = kw[i] & kw[j]
            union = kw[i] | kw[j]
            full_shared = kw_full[i] & kw_full[j]
            full_union = kw_full[i] | kw_full[j]
            title_sim = len(shared) / max(1, len(union))
            if b["source"] == a["source"]:  # same site: only merge exact re-posts
                if title_sim >= 0.8:
                    lead_of[i] = j
                    break
                continue
            same_title = len(shared) >= 3 and title_sim >= 0.25
            same_story = len(shared) >= 2 and len(full_shared) >= 6 and len(full_shared) / max(1, len(full_union)) >= 0.3
            if same_title or same_story:
                lead_of[i] = j
                break
    groups = defaultdict(list)
    for i, l in enumerate(lead_of):
        groups[l].append(i)
    for l, members in groups.items():
        lead = articles[l]
        for i in members:
            articles[i]["cluster"] = lead["url"]
            articles[i]["lead"] = i == l
        lead["also"] = [{"source": articles[i]["source"], "url": articles[i]["url"]} for i in members if i != l]
    return articles


def build_trends(all_articles: list[dict], topics: dict[str, str], days: int = 30) -> dict:
    """Daily topic counts by publish date (IST) for the last `days` days, plus rising/falling topics."""
    today = datetime.now(IST).date()
    dates = [(today - timedelta(days=d)).isoformat() for d in range(days - 1, -1, -1)]
    idx = {d: k for k, d in enumerate(dates)}
    rx = {name: re.compile(p, re.I) for name, p in topics.items()}
    counts = {name: [0] * days for name in topics}
    totals = [0] * days
    seen = set()
    for a in all_articles:
        if a["url"] in seen or not a.get("published"):
            continue
        seen.add(a["url"])
        d = datetime.fromisoformat(a["published"]).astimezone(IST).date().isoformat()
        if d not in idx:
            continue
        k = idx[d]
        totals[k] += 1
        text = a["title"] + " " + a.get("summary", "")
        for name, r in rx.items():
            if r.search(text):
                counts[name][k] += 1

    def share(name, lo, hi):
        t = sum(totals[lo:hi])
        return (sum(counts[name][lo:hi]) / t) if t else 0.0

    movers = []
    for name in topics:
        recent, before = share(name, days - 7, days), share(name, days - 14, days - 7)
        n_recent = sum(counts[name][days - 7:])
        if n_recent < 2 and sum(counts[name][days - 14:days - 7]) < 2:
            continue
        change = (recent - before) / before if before else (1.0 if recent else 0.0)
        movers.append({"topic": name, "recent": n_recent, "share": round(recent * 100, 1), "change": round(change * 100)})
    baseline_ok = sum(totals[days - 14:days - 7]) >= 30  # enough old data for an honest % change?
    if not baseline_ok:
        hot = sorted(movers, key=lambda m: -m["recent"])[:6]
        for m in hot:
            m["change"] = None
        rising, falling = hot, []
    else:
        rising = sorted([m for m in movers if m["change"] > 0], key=lambda m: (-m["change"], -m["recent"]))[:6]
        falling = sorted([m for m in movers if m["change"] < 0], key=lambda m: m["change"])[:6]
    history_days = sum(1 for t in totals if t)
    return {
        "updated": datetime.now(IST).isoformat(timespec="minutes"),
        "dates": dates,
        "totals": totals,
        "topics": {n: c for n, c in counts.items() if sum(c)},
        "rising": rising,
        "falling": falling,
        "days_with_data": history_days,
        "baseline_ok": baseline_ok,
    }


def load_archive(archive_dir: Path) -> list[dict]:
    out = []
    for f in sorted(archive_dir.glob("*.json")):
        try:
            out.extend(json.loads(f.read_text(encoding="utf-8")))
        except (ValueError, OSError):
            pass
    return out
