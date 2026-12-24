"""Write the Daily AI Briefing with an LLM (Google Gemini by default).

Runs at most once a day (the first run after BRIEFING_HOUR_IST). It reads today's
top stories from data/news.json and asks the model for:
  - a one-line headline for the day
  - 5 key points, each with a short summary, a student-friendly explanation,
    and links to the stories it is based on
  - a "term of the day" for learners

Output: data/briefings/YYYY-MM-DD.json and data/briefings/index.json.
If the model can't be reached, it logs a warning and the site keeps showing
the previous briefing. It never breaks the news update.

Provider: any OpenAI-compatible chat API. Defaults to Google Gemini's
OpenAI-compatible endpoint. Configure with:
  AI_API_KEY  (secret)    API key, e.g. a Gemini key from Google AI Studio
  AI_BASE_URL (optional)  defaults to Gemini's OpenAI-compatible base URL
  AI_MODEL    (optional)  if unset, the newest available "flash" model is picked
"""
from __future__ import annotations

import json
import os
import re
import sys
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NEWS_FILE = ROOT / "data" / "news.json"
OUT_DIR = ROOT / "data" / "briefings"
IST = timezone(timedelta(hours=5, minutes=30))
BRIEFING_HOUR_IST = 12
BASE_URL = (os.environ.get("AI_BASE_URL") or "https://generativelanguage.googleapis.com/v1beta/openai").rstrip("/")
MAX_STORIES = 45

SYSTEM = """You are the editor of AiVidya, a daily AI news site for students and AI enthusiasts.
Write ONLY from the numbered stories you are given. Never add facts, numbers, names or dates that are
not in them. If a story is vague, stay vague. Plain, friendly English. No hype words like
"revolutionary" or "game-changing". Reply with JSON only."""

PROMPT = """Today's top AI stories (number. [source] title: summary):

{stories}

Return JSON with exactly this shape:
{{
  "headline": "one sentence (max 18 words) capturing the day in AI",
  "points": [
    {{
      "title": "short title, max 8 words",
      "summary": "2 sentences on what happened and why it matters",
      "student": "1-2 sentences explaining it to a first-year student, defining any jargon",
      "sources": [story numbers this point is based on]
    }}
  ],
  "term": {{"word": "one technical term from today's news", "meaning": "a one-sentence plain-English definition"}}
}}
Give exactly 5 points covering different stories. Prefer stories covered by several sources,
and mix product news, research and industry."""


def pick_stories(news: dict) -> list[dict]:
    now = datetime.now(timezone.utc)
    leads = [a for a in news["articles"] if a.get("lead", True)]

    def score(a):
        age_h = 999
        if a.get("published"):
            age_h = (now - datetime.fromisoformat(a["published"])).total_seconds() / 3600
        recency = max(0.0, 1 - age_h / 72)
        return recency * 2 + len(a.get("also", [])) * 1.5 + (0.3 if a.get("category") != "Papers" else 0)

    ranked = sorted(leads, key=score, reverse=True)
    # Keep at most 8 papers so research doesn't crowd out the news.
    out, papers = [], 0
    for a in ranked:
        if a.get("category") == "Papers":
            if papers >= 8:
                continue
            papers += 1
        out.append(a)
        if len(out) >= MAX_STORIES:
            break
    return out


def _request(path: str, key: str, body: dict | None = None) -> dict:
    req = urllib.request.Request(f"{BASE_URL}/{path}", method="POST" if body else "GET",
                                 data=json.dumps(body).encode() if body else None,
                                 headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as r:
        raw = r.read().decode("utf-8", "replace")
    try:
        return json.loads(raw)
    except ValueError:
        raise ValueError(f"non-JSON response: {raw[:300]!r}")


def pick_models(key: str) -> list[str]:
    """AI_MODEL if set; otherwise the newest general 'flash' models the key can use."""
    if os.environ.get("AI_MODEL", "").strip():
        return [os.environ["AI_MODEL"].strip()]
    try:
        ids = [m["id"].split("/")[-1] for m in _request("models", key).get("data", [])]
    except (urllib.error.URLError, ValueError, KeyError, TimeoutError) as e:
        print(f"[briefing] couldn't list models ({e}); using defaults", file=sys.stderr)
        ids = []
    skip = ("image", "tts", "audio", "live", "embedding", "vision", "exp", "preview", "lite", "thinking")
    flash = [i for i in ids if "flash" in i and not any(w in i for w in skip)]

    def version(i):
        nums = re.findall(r"\d+(?:\.\d+)?", i)
        return float(nums[0]) if nums else 0.0
    flash.sort(key=version, reverse=True)
    return (flash[:3] or []) + ["gemini-flash-latest", "gemini-2.5-flash"]


def extract_json(text: str) -> dict:
    text = re.sub(r"^```(?:json)?|```$", "", text.strip()).strip()
    try:
        return json.loads(text)
    except ValueError:
        m = re.search(r"\{.*\}", text, re.S)
        if not m:
            raise
        return json.loads(m.group(0))


def call_model(model: str, key: str, user: str) -> dict:
    body = {
        "model": model,
        "messages": [{"role": "system", "content": SYSTEM}, {"role": "user", "content": user}],
        "temperature": 0.3,
        "max_tokens": 8000,  # thinking models spend part of this on reasoning
        "response_format": {"type": "json_object"},
    }
    try:
        data = _request("chat/completions", key, body)
    except urllib.error.HTTPError as e:
        if e.code != 400:
            raise
        body.pop("response_format")  # some providers/models reject it: retry without
        data = _request("chat/completions", key, body)
    if "choices" not in data:
        raise ValueError(f"unexpected response: {json.dumps(data)[:300]}")
    return extract_json(data["choices"][0]["message"].get("content") or "")


def validate(raw: dict, stories: list[dict]) -> dict:
    points = []
    for p in raw.get("points", [])[:5]:
        refs = [n for n in p.get("sources", []) if isinstance(n, int) and 1 <= n <= len(stories)]
        if not refs or not p.get("title") or not p.get("summary"):
            continue  # drop points that don't cite a real story
        points.append({
            "title": str(p["title"])[:90],
            "summary": str(p["summary"])[:500],
            "student": str(p.get("student", ""))[:400],
            "sources": [{"title": stories[n - 1]["title"], "source": stories[n - 1]["source"], "url": stories[n - 1]["url"]} for n in refs[:4]],
        })
    if len(points) < 3:
        raise ValueError(f"model returned only {len(points)} usable points")
    term = raw.get("term") or {}
    return {
        "headline": str(raw.get("headline", "Today in AI"))[:160],
        "points": points,
        "term": {"word": str(term.get("word", ""))[:60], "meaning": str(term.get("meaning", ""))[:300]} if term.get("word") else None,
    }


def main() -> None:
    now = datetime.now(IST)
    today = now.strftime("%Y-%m-%d")
    out_file = OUT_DIR / f"{today}.json"
    force = os.environ.get("FORCE_BRIEFING") == "true"
    if out_file.exists() and not force:
        return
    if now.hour < BRIEFING_HOUR_IST and not force:
        return
    token = os.environ.get("AI_API_KEY", "").strip()
    if not token:
        print("[briefing] no AI_API_KEY secret set, skipping (see README > Configuration)", file=sys.stderr)
        return

    news = json.loads(NEWS_FILE.read_text(encoding="utf-8"))
    stories = pick_stories(news)
    if len(stories) < 8:
        print("[briefing] not enough stories yet", file=sys.stderr)
        return
    listing = "\n".join(
        f"{i}. [{a['source']}{' +' + str(len(a.get('also', []))) + ' more' if a.get('also') else ''}] {a['title']}: {a.get('summary', '')[:220]}"
        for i, a in enumerate(stories, 1))

    seen = []
    for model in pick_models(token):
        if model in seen:
            continue
        seen.append(model)
        try:
            briefing = validate(call_model(model, token, PROMPT.format(stories=listing)), stories)
            break
        except (urllib.error.URLError, KeyError, ValueError, TimeoutError) as e:
            detail = e.read().decode()[:300] if isinstance(e, urllib.error.HTTPError) else e
            print(f"[briefing] {model} failed: {type(e).__name__}: {detail}", file=sys.stderr)
    else:
        return

    briefing.update({"date": today, "generated": now.isoformat(timespec="minutes"), "model": model, "stories_read": len(stories)})
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    out_file.write_text(json.dumps(briefing, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    dates = sorted((f.stem for f in OUT_DIR.glob("????-??-??.json")), reverse=True)
    (OUT_DIR / "index.json").write_text(json.dumps(dates) + "\n", encoding="utf-8")
    print(f"[briefing] wrote {out_file.name} with {model}", file=sys.stderr)


if __name__ == "__main__":
    main()
