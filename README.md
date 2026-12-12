# 🧠 AiVidya

**AI news, trends, blogs, vlogs and learning: all in one place, for AI nerds and students.**

*Vidya* (विद्या) means *knowledge*.

| Page | What it does |
|---|---|
| **Home** | Trending AI topics, the latest news, and community posts |
| **News** | Stories from 11 sources (research labs, papers, tech news, Hacker News), with search, category and trending-topic filters |
| **Blogs & Vlogs** | Community posts written in Markdown. Vlogs embed a YouTube video |
| **Write** | Markdown editor with live preview, autosaved drafts, and one-click *Publish on GitHub* |
| **Learn** | A beginner roadmap, free courses and an AI glossary |
| **Saved** | Your starred news stories, kept in your browser |

It's a **static site**: plain HTML, CSS and JavaScript. No server, no database, no build step.

## How it updates itself

`.github/workflows/update-news.yml` runs on GitHub's servers **3 times a day** (08:47, 14:13 and 20:41 IST):

1. `scripts/fetch_news.py` pulls the latest stories from the RSS feeds, tags topics and works out what's trending.
2. It saves `data/news.json` (used by the site) and a daily archive in `data/archive/`.
3. It commits the update **under your name**, so it counts on your GitHub contribution graph.

`.github/workflows/build-posts.yml` rebuilds `posts/index.json` whenever a new post is added.

## One-time setup

1. **Commit identity:** go to **Settings → Secrets and variables → Actions → Variables** and add:
   - `GIT_NAME`: your name
   - `GIT_EMAIL`: an email **verified on your GitHub account** (or your `…@users.noreply.github.com` address)
2. **Permissions:** go to **Settings → Actions → General → Workflow permissions** and choose **Read and write permissions**.
3. **First run:** go to **Actions → Update AI news → Run workflow**.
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

- **News sources and trending topics:** `FEEDS` and `TOPICS` in `scripts/fetch_news.py`
- **Update times:** the `cron` lines in `.github/workflows/update-news.yml` (in UTC: IST minus 5:30)
- **Colours:** the CSS variables at the top of `assets/style.css`
- **Repo used by the Publish button:** `CONFIG` at the top of `assets/app.js`
