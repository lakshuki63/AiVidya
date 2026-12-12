# 🧠 AiVidya

**AI news, trends, blogs, vlogs and learning: all in one place, for AI nerds and students.**

*Vidya* (विद्या) means *knowledge*.

| Page | What it does |
|---|---|
| **Home** | Today's AI briefing, hottest topics, the latest news, and community posts |
| **🧠 Briefing** | A daily 5-point summary of AI news **written by an LLM** from that day's top 45 stories, with a 🎓 *Student mode* that explains the jargon and links to every source |
| **News** | Stories from 11 sources (research labs, papers, tech news, Hacker News), with search, category and topic filters. **The same story from several sites is grouped into one card** ("🔗 3 sources") |
| **📈 Trends** | **AI Trend Radar**: daily topic counts over 30 days, a "Rising this week" list with week-over-week change, and an interactive chart with a table view |
| **Blogs & Vlogs** | Community posts written in Markdown. Vlogs embed a YouTube video |
| **Write** | Markdown editor with live preview, autosaved drafts, and one-click *Publish on GitHub* |
| **Learn** | A beginner roadmap, free courses and an AI glossary |
| **Saved** | Your starred news stories, kept in your browser |

It's a **static site**: plain HTML, CSS and JavaScript. No server, no database, no build step.

## How it works

```
 RSS/Atom feeds (11)          GitHub Actions (hourly, random 1–6 commits/day)
        │                                     │
        ▼                                     ▼
 fetch_news.py ──► topic tagging ──► analysis.py: story clustering + trend history
        │                                     │
        ▼                                     ▼
 data/news.json            data/trends.json            briefing.py ──► GitHub Models (LLM)
 data/archive/*.json                                         │
        └──────────────────────┬─────────────────────────────┘
                               ▼
                 git commit ──► Vercel redeploys the static site
```

- **`scripts/fetch_news.py`** pulls the feeds (standard-library Python, no dependencies), cleans the summaries, tags each story with topics, and keeps a daily archive.
- **`scripts/analysis.py`**
  - **Story clustering:** compares keyword overlap in titles and summaries (Jaccard similarity, within a 72-hour window) to merge the same news from different outlets. It also removes re-posts from the same site.
  - **Trend Radar:** buckets every archived story by publish date (IST), counts topics per day, and compares this week's *share* of coverage with last week's to find rising and cooling topics. It only shows % changes once there's enough history to be meaningful.
- **`scripts/briefing.py`** sends the day's top 45 stories (ranked by recency and how many outlets covered them) to a free model on **GitHub Models**, using the workflow's own token. Output is strict JSON. Every point must cite real story numbers, and uncited points are dropped. If the model is unavailable, the site keeps showing the last briefing.
- **`scripts/should_run.py`** gives each day a random plan of 1–6 update times, seeded by the date, so there's no state to store.

The workflow commits under your name (`GIT_NAME` / `GIT_EMAIL` variables), so updates count on your contribution graph.

`.github/workflows/build-posts.yml` rebuilds `posts/index.json` whenever a new post is added.

## One-time setup

1. **Commit identity:** go to **Settings → Secrets and variables → Actions → Variables** and add:
   - `GIT_NAME`: your name
   - `GIT_EMAIL`: an email **verified on your GitHub account** (or your `…@users.noreply.github.com` address)
2. **Permissions:** go to **Settings → Actions → General → Workflow permissions** and choose **Read and write permissions**.
3. **First run:** go to **Actions → Update AI news → Run workflow** (tick *Re-write today's AI briefing* to get one straight away).
4. **Go live:** go to **Settings → Pages → Deploy from a branch → `main` / `(root)`**.
   The site will be at `https://lakshuki63.github.io/AiVidya/`.
   (GitHub Pages is free for public repos. Private repos need GitHub Pro, or you can host free on Netlify, Vercel or Cloudflare Pages.)
5. **Private repo?** Turn on **Private contributions** on your profile so the green squares show for everyone.

## Writing a post

Use the **Write** page on the site, or add a file to `posts/` like `2026-12-12-my-post.md`:

```markdown
---
title: My post
author: Your Name
date: 2026-12-12
tags: llms, beginners
type: blog          # or vlog
video: https://www.youtube.com/watch?v=...   # vlogs only
summary: One line for the card.
---

Write in **Markdown** here.
```

## Run it locally

```bash
python -m http.server 8000
# open http://localhost:8000
```

## Customise

- **AI model for the briefing:** set an `AI_MODEL` repository variable (e.g. `openai/gpt-4.1`). Default: `openai/gpt-4.1-mini`, with automatic fallbacks.
- **Re-write today's briefing:** Actions → Update AI news → Run workflow → tick *Re-write today's AI briefing*.
- **News sources and trending topics:** `FEEDS` and `TOPICS` in `scripts/fetch_news.py`
- **How many updates a day:** `COUNTS` and `WEIGHTS` in `scripts/should_run.py`
- **Colours:** the CSS variables at the top of `assets/style.css`
- **Repo used by the Publish button:** `CONFIG` at the top of `assets/app.js`
