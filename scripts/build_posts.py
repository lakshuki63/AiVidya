"""Build posts/index.json from the Markdown files in posts/.

Each post starts with a small front-matter block:

---
title: My first post
author: Lakshuki
date: 2026-12-12
tags: llms, beginners
type: blog            # or: vlog
video: https://www.youtube.com/watch?v=XXXXXXXXXXX   (vlogs only)
summary: One line shown on the card.
---
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
POSTS = ROOT / "posts"
FM = re.compile(r"^---\s*\n(.*?)\n---\s*\n?(.*)$", re.S)


def parse(path: Path) -> dict | None:
    text = path.read_text(encoding="utf-8")
    m = FM.match(text)
    meta, body = ({}, text) if not m else (dict(
        (k.strip().lower(), v.strip()) for k, v in
        (line.split(":", 1) for line in m.group(1).splitlines() if ":" in line)
    ), m.group(2))
    words = len(re.findall(r"\w+", body))
    first_para = next((p for p in body.split("\n\n") if p.strip() and not p.lstrip().startswith("#")), "")
    return {
        "slug": path.stem,
        "title": meta.get("title") or path.stem.replace("-", " ").title(),
        "author": meta.get("author", "Anonymous"),
        "date": meta.get("date", ""),
        "tags": [t.strip() for t in meta.get("tags", "").split(",") if t.strip()],
        "type": "vlog" if meta.get("type", "").lower() == "vlog" or meta.get("video") else "blog",
        "video": meta.get("video", ""),
        "summary": meta.get("summary") or re.sub(r"[#*_`>\[\]]", "", first_para).strip()[:200],
        "minutes": max(1, round(words / 200)),
    }


def main() -> None:
    posts = [p for p in (parse(f) for f in sorted(POSTS.glob("*.md"))) if p]
    posts.sort(key=lambda p: p["date"], reverse=True)
    (POSTS / "index.json").write_text(json.dumps(posts, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Indexed {len(posts)} posts")


if __name__ == "__main__":
    main()
