"""Fetch the latest AI news from RSS/Atom feeds and work out trending topics.

Writes:
  data/news.json             - latest articles + trending topics (read by the website)
  data/archive/YYYY-MM-DD.json - every article seen on that day (keeps history)

Uses only the Python standard library, so the GitHub Action needs no installs.
Prints a short commit message on stdout.
"""
from __future__ import annotations

import html
import json
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

from analysis import build_trends, cluster, load_archive

ROOT = Path(__file__).resolve().parent.parent
NEWS_FILE = ROOT / "data" / "news.json"
ARCHIVE_DIR = ROOT / "data" / "archive"
TRENDS_FILE = ROOT / "data" / "trends.json"
IST = timezone(timedelta(hours=5, minutes=30))

# name, url, category
FEEDS = [
    ("Hugging Face", "https://huggingface.co/blog/feed.xml", "Open source"),
    ("Google DeepMind", "https://deepmind.google/blog/rss.xml", "Research lab"),
    ("OpenAI", "https://openai.com/news/rss.xml", "Research lab"),
    ("Google AI", "https://blog.google/technology/ai/rss/", "Research lab"),
    ("MIT Tech Review", "https://www.technologyreview.com/topic/artificial-intelligence/feed", "News"),
    ("TechCrunch AI", "https://techcrunch.com/category/artificial-intelligence/feed/", "News"),
    ("The Verge AI", "https://www.theverge.com/rss/ai-artificial-intelligence/index.xml", "News"),
    ("VentureBeat AI", "https://venturebeat.com/category/ai/feed/", "News"),
    ("arXiv cs.AI", "https://rss.arxiv.org/rss/cs.AI", "Papers"),
    ("arXiv cs.LG", "https://rss.arxiv.org/rss/cs.LG", "Papers"),
    ("Hacker News", "https://hnrss.org/newest?q=AI+OR+LLM&points=100", "Community"),
]

MAX_PER_FEED = 12
MAX_TOTAL = 150

# Topics we look for in headlines to build the "Trending" bar.
TOPICS = {
    "LLMs": r"\bllms?\b|large language model|language model",
    "AI Agents": r"\bagents?\b|agentic",
    "Open Source": r"open[- ]source|open[- ]weights?",
    "Robotics": r"robot",
    "Multimodal": r"multimodal|vision[- ]language|\bvlm",
    "Image & Video Gen": r"diffusion|image generat|video generat|text-to-(image|video)",
    "Reasoning": r"reasoning",
    "RAG & Search": r"\brag\b|retrieval",
    "AI Safety": r"safety|alignment|jailbreak",
    "Regulation": r"regulat|\blaws?\b|policy|\bai act\b",
    "Chips & Compute": r"\bgpus?\b|nvidia|\bchips?\b|\bcompute\b|datacenter|data center",
    "Fine-tuning": r"fine[- ]tun|lora\b",
    "Benchmarks": r"benchmark|leaderboard",
    "Coding AI": r"coding|code generation|copilot|developer",
    "Speech & Audio": r"speech|audio|voice",
    "Healthcare AI": r"health|medical|clinical|drug",
    "Startups & Funding": r"\braises\b|funding|startup|\bvaluation|acquir",
    "Education": r"student|education|learning platform|\bcourses?\b",
}

ATOM = "{http://www.w3.org/2005/Atom}"
TAG_RE = re.compile(r"<[^>]+>")


def clean(text: str | None, limit: int = 0) -> str:
    text = html.unescape(TAG_RE.sub(" ", text or ""))
    text = re.sub(r"\s+", " ", text).strip()
    if limit and len(text) > limit:
        text = text[: limit - 1].rsplit(" ", 1)[0] + "…"
    return text


def tidy_summary(text: str) -> str:
    """Remove feed boilerplate (arXiv headers, Hacker News link lists)."""
    text = re.sub(r"^arXiv:\S+\s+Announce Type:\s*\S+\s*(Abstract:)?\s*", "", text or "")
    if text.startswith("Article URL:"):
        m = re.search(r"Points:\s*(\d+).*?# Comments:\s*(\d+)", text)
        return f"Discussed on Hacker News · {m.group(1)} points · {m.group(2)} comments" if m else ""
    return text


def parse_date(value: str | None) -> datetime | None:
    if not value:
        return None
    value = value.strip()
    try:
        d = parsedate_to_datetime(value)
    except (TypeError, ValueError):
        try:
            d = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=timezone.utc)
    return d.astimezone(timezone.utc)


def parse_feed(xml_bytes: bytes, source: str, category: str) -> list[dict]:
    root = ET.fromstring(xml_bytes)
    out = []
    # RSS 2.0 / RSS 1.0 (<item>) and Atom (<entry>)
    items = root.iter()
    for el in items:
        tag = el.tag.split("}")[-1]
        if tag not in ("item", "entry"):
            continue
        def find(*names):
            for child in el:
                if child.tag.split("}")[-1] in names:
                    return child
            return None
        title_el = find("title")
        link_el = find("link")
        link = ""
        if link_el is not None:
            link = (link_el.get("href") or link_el.text or "").strip()
        if not link:
            guid = find("guid", "id")
            link = (guid.text or "").strip() if guid is not None else ""
        summary_el = find("description", "summary", "content", "encoded")
        date_el = find("pubDate", "published", "updated", "date")
        title = clean(title_el.text if title_el is not None else "", 200)
        if not title or not link.startswith("http"):
            continue
        d = parse_date(date_el.text if date_el is not None else None)
        out.append({
            "title": title,
            "url": link,
            "source": source,
            "category": category,
            "summary": clean(summary_el.text if summary_el is not None else "", 280),
            "published": d.isoformat() if d else None,
        })
        if len(out) >= MAX_PER_FEED:
            break
    return out


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers={
        "User-Agent": "AiVidyaBot/1.0 (+https://github.com/lakshuki63/AiVidya)",
        "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml",
    })
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.read()


def trending(articles: list[dict]) -> list[dict]:
    counts = []
    for name, pattern in TOPICS.items():
        rx = re.compile(pattern, re.I)
        n = sum(1 for a in articles if rx.search(a["title"] + " " + a["summary"]))
        if n:
            counts.append({"topic": name, "count": n})
    counts.sort(key=lambda t: -t["count"])
    return counts[:12]


def tag_topics(article: dict) -> list[str]:
    text = article["title"] + " " + article["summary"]
    return [name for name, p in TOPICS.items() if re.search(p, text, re.I)][:3]


def main() -> None:
    old = json.loads(NEWS_FILE.read_text(encoding="utf-8")) if NEWS_FILE.exists() else {"articles": []}
    old_urls = {a["url"] for a in old.get("articles", [])}

    articles: list[dict] = []
    ok, failed = [], []
    offline = "--offline" in sys.argv  # rebuild from saved data without fetching (for testing)
    for name, url, cat in ([] if offline else FEEDS):
        try:
            got = parse_feed(fetch(url), name, cat)
            articles.extend(got)
            ok.append(name)
        except Exception as e:  # one bad feed must never break the run
            failed.append(name)
            print(f"[warn] {name}: {e}", file=sys.stderr)

    # Keep older articles too, so the page never goes empty if feeds fail.
    seen = set()
    merged = []
    for a in articles + old.get("articles", []):
        if a["url"] in seen:
            continue
        seen.add(a["url"])
        a["summary"] = tidy_summary(a.get("summary", ""))
        a["topics"] = tag_topics(a)
        for k in ("cluster", "lead", "also"):
            a.pop(k, None)
        merged.append(a)
    merged.sort(key=lambda a: a.get("published") or "", reverse=True)
    merged = cluster(merged[:MAX_TOTAL])

    now = datetime.now(IST)
    data = {
        "updated": now.isoformat(timespec="minutes"),
        "sources_ok": ok,
        "sources_failed": failed,
        "trending": trending(merged[:80]),
        "articles": merged,
    }
    NEWS_FILE.parent.mkdir(parents=True, exist_ok=True)
    NEWS_FILE.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")

    # Daily archive: everything fetched today, de-duplicated.
    ARCHIVE_DIR.mkdir(parents=True, exist_ok=True)
    day_file = ARCHIVE_DIR / f"{now:%Y-%m-%d}.json"
    day = json.loads(day_file.read_text(encoding="utf-8")) if day_file.exists() else []
    day_urls = {a["url"] for a in day}
    day += [a for a in articles if a["url"] not in day_urls]
    day_file.write_text(json.dumps(day, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")

    # Trend Radar: topic counts per day over the last 30 days, from the whole archive.
    trends = build_trends(load_archive(ARCHIVE_DIR) + merged, TOPICS)
    TRENDS_FILE.write_text(json.dumps(trends, ensure_ascii=False) + "\n", encoding="utf-8")

    new = sum(1 for a in articles if a["url"] not in old_urls)
    top = data["trending"][0]["topic"] if data["trending"] else "AI"
    print(f"News update {now:%d %b %H:%M}: {new} new stories, trending: {top}")


if __name__ == "__main__":
    main()
