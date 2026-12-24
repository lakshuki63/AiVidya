<div align="center">

# AiVidya

**An AI news, trends and learning platform for students and practitioners.**


![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-ES2022-F7DF1E?logo=javascript&logoColor=black)
![GitHub Actions](https://img.shields.io/badge/CI%2FCD-GitHub%20Actions-2088FF?logo=githubactions&logoColor=white)
![Gemini](https://img.shields.io/badge/LLM-Google%20Gemini-4285F4?logo=googlegemini&logoColor=white)
![Vercel](https://img.shields.io/badge/Deployed%20on-Vercel-000000?logo=vercel)

</div>

---

## Overview

AiVidya brings together news from AI research labs, academic preprints, open-source communities and the tech press. It cleans and de-duplicates the stories, analyses them for emerging topics, and uses a large language model to write a daily briefing. Students can also publish their own articles and video blogs on the platform.

The site needs no backend server or database. A scheduled data pipeline produces versioned JSON datasets, and a static front end renders them.

## Features

| Feature | Description |
|---|---|
| **Daily AI Briefing** | An LLM-generated summary of the day's five most important developments, based on the top 45 stories. Every point cites its sources. A *Student mode* rewrites each point for beginners and defines technical terms. |
| **AI Trend Radar** | A 30-day time series of coverage for 18 AI topics. Shows topics rising or cooling week over week, with an interactive chart and an accessible table view. |
| **Story clustering** | Detects when several outlets report the same story and merges them into a single card attributed to every source. |
| **News feed** | Aggregates 11 sources, including research labs, arXiv (cs.AI, cs.LG), tech media and Hacker News, with full-text search, category filters and topic filters. |
| **Blogs & vlogs** | Community posts written in Markdown. Video posts embed YouTube content. |
| **Markdown editor** | Live preview, autosaved drafts and one-click publishing to the repository. |
| **Learning hub** | A structured learning roadmap, curated free courses and a glossary of core AI terms. |
| **Reading list** | Readers can bookmark stories for later, stored locally in the browser. |

The interface supports light and dark themes, works on mobile, and is built with semantic, accessible HTML.

## Architecture

```
                ┌──────────────────────────────────────────────┐
  11 RSS/Atom   │  Data pipeline (GitHub Actions, scheduled)   │
  feeds  ──────►│                                              │
                │  fetch_news.py   ingest · clean · tag topics │
                │        │                                     │
                │  analysis.py     clustering · trend series   │
                │        │                                     │
                │  briefing.py ──► Gemini API (LLM)            │
                └────────┬─────────────────────────────────────┘
                         ▼
          data/news.json · data/trends.json · data/briefings/
                         │
                         ▼
          Static front end (HTML · CSS · vanilla JS) ──► Vercel
```

### Data pipeline

- **Ingestion** (`scripts/fetch_news.py`): parses RSS 2.0, RSS 1.0 (RDF) and Atom feeds using only the Python standard library. It normalises dates to UTC, strips feed boilerplate, and tags each story against a set of topic patterns. A failing source is logged and skipped, so it never interrupts a run. A daily archive keeps the full history.
- **Story clustering** (`scripts/analysis.py`): measures keyword similarity between headlines and summaries using Jaccard overlap, within a 72-hour window. Stories that pass the threshold are grouped under a lead story. Research papers are never merged, and exact re-posts from the same outlet are removed.
- **Trend analysis** (`scripts/analysis.py`): buckets every archived story by publication date (IST) to build daily counts per topic. Momentum is each topic's *share* of total coverage this week compared with last week, which keeps the measure robust when overall news volume changes. Percentage changes are only shown once there's enough history for them to be meaningful.
- **LLM briefing** (`scripts/briefing.py`): ranks stories by recency and how many outlets covered them, then prompts an LLM (Google Gemini by default, via its OpenAI-compatible API) for structured JSON output. Several guardrails apply:
  - the model may only use the supplied stories
  - every point must cite valid story references, and uncited points are dropped
  - output fields are length-limited
  - the provider is configurable, and the script picks the newest available model with fallbacks
  - if generation fails, the previous briefing stays live

### Front end

A single-page application with hash-based routing, written in dependency-free JavaScript. Markdown is rendered with [marked](https://github.com/markedjs/marked) and sanitised with [DOMPurify](https://github.com/cure53/DOMPurify). The trend chart is a custom SVG component with a crosshair tooltip. Its colour palette was checked for colour-vision-deficiency separation and contrast in both themes.

## Project structure

```
.
├── index.html                 # App shell
├── assets/
│   ├── app.js                 # Routing, pages, chart, editor
│   └── style.css              # Design tokens and components (light/dark)
├── scripts/
│   ├── fetch_news.py          # Feed ingestion and topic tagging
│   ├── analysis.py            # Story clustering and trend series
│   ├── briefing.py            # LLM daily briefing
│   ├── build_posts.py         # Builds the post index from Markdown front matter
│   └── should_run.py          # Pipeline scheduling
├── data/                      # Generated datasets (news, trends, briefings, archive)
├── posts/                     # Community posts (Markdown)
└── .github/workflows/         # Data pipeline and post indexing
```

## Getting started

### Run locally

```bash
git clone https://github.com/lakshuki63/AiVidya.git
cd AiVidya
python -m http.server 8000      # then open http://localhost:8000
```

### Refresh the data locally

```bash
cd scripts
python fetch_news.py            # fetch feeds, cluster stories, update trends
python build_posts.py           # rebuild the post index
AI_API_KEY=<gemini-key> FORCE_BRIEFING=true python briefing.py
```

### Configuration

Repository variables (**Settings → Secrets and variables → Actions → Variables**):

| Variable | Purpose |
|---|---|
| `GIT_NAME`, `GIT_EMAIL` | Author identity for pipeline updates |
| `AI_MODEL` *(optional)* | Model ID for the briefing. Defaults to the newest available Gemini Flash model |
| `AI_BASE_URL` *(optional)* | Any OpenAI-compatible API base URL. Defaults to Gemini |

Repository secret (**Secrets** tab):

| Secret | Purpose |
|---|---|
| `AI_API_KEY` | API key for the briefing model, e.g. a Gemini key from [Google AI Studio](https://aistudio.google.com/apikey) |

The workflow needs **Read and write permissions** (**Settings → Actions → General**).

You can customise sources, topics and the pipeline:
- **Sources and topics:** `FEEDS` and `TOPICS` in `scripts/fetch_news.py`
- **Clustering thresholds:** `cluster()` in `scripts/analysis.py`
- **Briefing prompt:** `SYSTEM` and `PROMPT` in `scripts/briefing.py`

## Contributing a post

Use the **Write** page on the site, or add a Markdown file to `posts/`:

```markdown
---
title: Building my first RAG application
author: Your Name
date: 2026-12-12
tags: rag, llms, tutorial
type: blog            # or: vlog
video: https://www.youtube.com/watch?v=...   # vlogs only
summary: A one-line description shown on the post card.
---

Your content in Markdown.
```

The post index rebuilds automatically when a new post is merged.

## Roadmap

- [ ] Semantic search over the archive using text embeddings
- [ ] Plain-language summaries of arXiv papers with difficulty levels
- [ ] Daily quiz generated from the news, for students
- [ ] Weekly email digest

## Acknowledgements

News content belongs to its respective publishers. AiVidya shows headlines and short excerpts and always links to the original source. AI-generated briefings are summaries; readers should consult the cited sources.

