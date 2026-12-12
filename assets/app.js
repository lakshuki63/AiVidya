/* AiVidya: a static single-page site. Routes live in the URL hash (#/news, #/post/slug …). */
const CONFIG = {
  repo: "lakshuki63/AiVidya",   // GitHub "owner/name" used by the Publish button
  branch: "main",
};

const $app = document.getElementById("app");
const state = { news: null, posts: null, trends: null, briefings: {} };

/* ---------------- helpers ---------------- */
const esc = (s = "") => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const safeUrl = u => /^https?:\/\//i.test(u || "") ? u : "#";
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};

function timeAgo(iso) {
  if (!iso) return "";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (isNaN(s)) return "";
  if (s < 60) return "just now";
  const units = [["year", 31536000], ["month", 2592000], ["week", 604800], ["day", 86400], ["hour", 3600], ["minute", 60]];
  for (const [u, n] of units) if (s >= n) { const v = Math.floor(s / n); return `${v} ${u}${v > 1 ? "s" : ""} ago`; }
  return "";
}
function fmtDate(d) {
  if (!d) return "";
  const x = new Date(d);
  return isNaN(x) ? esc(d) : x.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
function toast(msg) {
  let t = document.querySelector(".toast");
  if (!t) { t = document.createElement("div"); t.className = "toast"; document.body.appendChild(t); }
  t.textContent = msg; t.classList.add("show");
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 2200);
}
async function getJSON(url, fallback) {
  try { const r = await fetch(url, { cache: "no-cache" }); if (!r.ok) throw 0; return await r.json(); }
  catch { return fallback; }
}
async function loadNews() { return state.news ??= await getJSON("data/news.json", { articles: [], trending: [] }); }
async function loadPosts() { return state.posts ??= await getJSON("posts/index.json", []); }
async function loadTrends() { return state.trends ??= await getJSON("data/trends.json", null); }
async function loadBriefingDates() { return state.briefingDates ??= await getJSON("data/briefings/index.json", []); }
async function loadBriefing(date) { return state.briefings[date] ??= await getJSON(`data/briefings/${date}.json`, null); }
const leadsOnly = list => list.filter(a => a.lead !== false);
function md(text) {
  const html = window.marked ? marked.parse(text) : `<pre>${esc(text)}</pre>`;
  return window.DOMPurify ? DOMPurify.sanitize(html) : esc(text);
}
function stripFrontMatter(text) {
  const m = text.match(/^---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/);
  if (!m) return { meta: {}, body: text };
  const meta = {};
  m[1].split("\n").forEach(l => { const i = l.indexOf(":"); if (i > 0) meta[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim(); });
  return { meta, body: m[2] };
}
function youtubeId(url) {
  const m = (url || "").match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/))([\w-]{11})/);
  return m ? m[1] : null;
}
const slugify = s => (s || "untitled").toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-").replace(/-+/g, "-").slice(0, 70) || "untitled";

/* ---------------- saved (bookmarks) ---------------- */
const saved = {
  all() { return store.get("aividya:saved", []); },
  has(url) { return this.all().some(a => a.url === url); },
  toggle(a) {
    let list = this.all();
    if (this.has(a.url)) list = list.filter(x => x.url !== a.url);
    else list.unshift(a);
    store.set("aividya:saved", list);
    return this.has(a.url);
  },
};

/* ---------------- card templates ---------------- */
function newsCard(a, i) {
  const on = saved.has(a.url);
  return `<article class="card">
    <div class="meta"><span class="source">${esc(a.source)}</span><span>·</span><span>${timeAgo(a.published) || esc(a.category || "")}</span>
      ${(a.also || []).length ? `<span class="multi" title="Also covered by ${esc(a.also.map(x => x.source).join(", "))}">🔗 ${a.also.length + 1} sources</span>` : ""}</div>
    <h3><a href="${esc(safeUrl(a.url))}" target="_blank" rel="noopener">${esc(a.title)}</a></h3>
    ${a.summary ? `<p>${esc(a.summary)}</p>` : ""}
    ${(a.also || []).length ? `<div class="also">Also on: ${a.also.map(x => `<a href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener">${esc(x.source)}</a>`).join(", ")}</div>` : ""}
    <div class="card-foot">
      <div>${(a.topics || []).slice(0, 2).map(t => `<span class="tag">${esc(t)}</span>`).join("")}</div>
      <button class="save-btn ${on ? "on" : ""}" data-save="${i}" title="${on ? "Remove from saved" : "Save for later"}" aria-label="Save">${on ? "★" : "☆"}</button>
    </div>
  </article>`;
}
function postCard(p) {
  return `<article class="card">
    <div class="meta"><span class="tag ${p.type === "vlog" ? "vlog" : ""}">${p.type === "vlog" ? "▶ Vlog" : "Blog"}</span>
      <span>${fmtDate(p.date)}</span><span>·</span><span>${p.minutes} min</span></div>
    <h3><a href="#/post/${encodeURIComponent(p.slug)}">${esc(p.title)}</a></h3>
    <p>${esc(p.summary)}</p>
    <div class="card-foot"><span class="meta">by ${esc(p.author)}</span>
      <div>${(p.tags || []).slice(0, 2).map(t => `<span class="tag">#${esc(t)}</span>`).join("")}</div></div>
  </article>`;
}
function bindSaveButtons(list) {
  $app.querySelectorAll("[data-save]").forEach(btn => btn.addEventListener("click", e => {
    e.preventDefault();
    const a = list[+btn.dataset.save];
    const on = saved.toggle({ title: a.title, url: a.url, source: a.source, summary: a.summary, published: a.published, topics: a.topics });
    btn.classList.toggle("on", on); btn.textContent = on ? "★" : "☆";
    toast(on ? "Saved to your reading list" : "Removed from saved");
  }));
}
const emptyNews = `<div class="empty"><h3>News is on its way 🚀</h3>
  <p>The first automatic update runs soon. You can also start it now from the repo's <b>Actions → Update AI news → Run workflow</b>.</p></div>`;

/* ---------------- pages ---------------- */
const pages = {
  async home() {
    const [news, posts, trends, dates] = await Promise.all([loadNews(), loadPosts(), loadTrends(), loadBriefingDates()]);
    // Home shows mostly news, plus the newest research paper.
    const leads = leadsOnly(news.articles);
    const top = [...leads.filter(a => a.category !== "Papers").slice(0, 5), ...leads.filter(a => a.category === "Papers").slice(0, 1)];
    const brief = dates.length ? await loadBriefing(dates[0]) : null;
    $app.innerHTML = `
      <section class="hero">
        <div>
          <h1>Stay ahead in <span class="grad">AI</span>.<br>Learn it. Write about it.</h1>
          <p>AiVidya brings the day's AI news, research and trends into one place for AI nerds and students, with a space to share your own blogs and vlogs.</p>
          <div class="hero-actions">
            <a class="btn btn-primary" href="#/news">Read today's news →</a>
            <a class="btn" href="#/write">✍️ Write a post</a>
          </div>
        </div>
        <div class="hero-card">
          <h3><span class="pulse"></span> Trending in AI right now</h3>
          <div class="chips">${news.trending.length ? news.trending.slice(0, 9).map(t =>
            `<a class="chip" href="#/news?topic=${encodeURIComponent(t.topic)}">${esc(t.topic)}<span class="n">${t.count}</span></a>`).join("")
            : `<span class="muted small">Trends appear after the first news update.</span>`}</div>
          <div class="stat-row">
            <div class="stat"><b>${news.articles.length}</b><span>stories</span></div>
            <div class="stat"><b>${(news.sources_ok || []).length || "11"}</b><span>sources</span></div>
            <div class="stat"><b>${posts.length}</b><span>posts</span></div>
          </div>
          <p class="muted small" style="margin:12px 0 0">${news.updated ? `Updated ${timeAgo(news.updated)}` : "Updates daily"}</p>
        </div>
      </section>

      ${brief ? `<section class="section"><a class="brief-teaser" href="#/briefing">
        <div><span class="kicker">🧠 Today's AI Briefing · ${fmtDate(brief.date)}</span>
        <h2>${esc(brief.headline)}</h2>
        <ul>${brief.points.slice(0, 3).map(p => `<li>${esc(p.title)}</li>`).join("")}</ul></div>
        <span class="btn btn-primary btn-sm">Read the briefing →</span></a></section>` : ""}

      ${trends && trends.rising.length ? `<section class="section">
        <div class="section-head"><h2>${trends.baseline_ok ? "🚀 Rising this week" : "🔥 Hottest this week"}</h2><a href="#/trends">Trend Radar →</a></div>
        <div class="chips">${trends.rising.map(r => `<a class="chip" href="#/trends?t=${encodeURIComponent(r.topic)}">${esc(r.topic)}<span class="n">${r.change != null ? (r.change > 0 ? "+" : "") + r.change + "%" : r.recent + " stories"}</span></a>`).join("")}</div>
      </section>` : ""}

      <section class="section">
        <div class="section-head"><h2>📰 Latest AI news</h2><a href="#/news">All news →</a></div>
        ${top.length ? `<div class="grid">${top.map(newsCard).join("")}</div>` : emptyNews}
      </section>

      <section class="section">
        <div class="section-head"><h2>✍️ From the community</h2><a href="#/blog">All posts →</a></div>
        ${posts.length ? `<div class="grid">${posts.slice(0, 3).map(postCard).join("")}</div>`
          : `<div class="empty"><h3>No posts yet</h3><p><a href="#/write">Be the first to write one!</a></p></div>`}
      </section>

      <section class="section">
        <div class="section-head"><h2>🎓 New to AI?</h2><a href="#/learn">Start learning →</a></div>
        <div class="grid">
          <a class="card" href="#/learn" style="text-decoration:none"><h3>🗺️ A learning roadmap</h3><p>From Python and math basics to building with LLMs, step by step.</p></a>
          <a class="card" href="#/learn" style="text-decoration:none"><h3>📚 Free courses</h3><p>Hand-picked free courses and videos.</p></a>
          <a class="card" href="#/learn" style="text-decoration:none"><h3>🔤 AI glossary</h3><p>Tokens, embeddings, RAG, fine-tuning… explained in one line each.</p></a>
        </div>
      </section>`;
    bindSaveButtons(top);
  },

  async news(params) {
    const news = await loadNews();
    let cat = params.get("cat") || "All", topic = params.get("topic") || "", q = "";
    const cats = ["All", ...new Set(news.articles.map(a => a.category).filter(Boolean))];
    $app.innerHTML = `
      <h1 class="page-title">AI News & Trends</h1>
      <p class="muted">${news.updated ? `Last updated ${timeAgo(news.updated)} · ` : ""}From ${(news.sources_ok || []).length || "11"} sources, refreshed several times a day. Stories covered by several sites are grouped into one card.</p>
      <div class="chips" id="topics">${news.trending.map(t =>
        `<button class="chip ${t.topic === topic ? "on" : ""}" data-topic="${esc(t.topic)}">🔥 ${esc(t.topic)}<span class="n">${t.count}</span></button>`).join("")}</div>
      <div class="toolbar">
        <input id="q" type="search" placeholder="Search headlines…" aria-label="Search news">
        <div class="chips" id="cats">${cats.map(c => `<button class="chip ${c === cat ? "on" : ""}" data-cat="${esc(c)}">${esc(c)}</button>`).join("")}</div>
      </div>
      <div id="list"></div>`;
    const render = () => {
      const list = leadsOnly(news.articles).filter(a =>
        (cat === "All" || a.category === cat) &&
        (!topic || (a.topics || []).includes(topic)) &&
        (!q || (a.title + " " + a.summary + " " + a.source + " " + (a.also || []).map(x => x.source).join(" ")).toLowerCase().includes(q)));
      document.getElementById("list").innerHTML = !news.articles.length ? emptyNews
        : list.length ? `<div class="grid">${list.map(newsCard).join("")}</div>`
        : `<div class="empty"><h3>No matches</h3><p>Try another search or filter.</p></div>`;
      bindSaveButtons(list);
    };
    document.getElementById("q").addEventListener("input", e => { q = e.target.value.trim().toLowerCase(); render(); });
    document.getElementById("cats").addEventListener("click", e => {
      const b = e.target.closest("[data-cat]"); if (!b) return;
      cat = b.dataset.cat; document.querySelectorAll("#cats .chip").forEach(c => c.classList.toggle("on", c === b)); render();
    });
    document.getElementById("topics").addEventListener("click", e => {
      const b = e.target.closest("[data-topic]"); if (!b) return;
      topic = topic === b.dataset.topic ? "" : b.dataset.topic;
      document.querySelectorAll("#topics .chip").forEach(c => c.classList.toggle("on", c.dataset.topic === topic)); render();
    });
    render();
  },

  async blog(params) {
    const posts = await loadPosts();
    let type = params.get("type") || "all", tag = params.get("tag") || "", q = "";
    const tags = [...new Set(posts.flatMap(p => p.tags))].sort();
    $app.innerHTML = `
      <div class="section-head"><div><h1 class="page-title">Blogs & Vlogs</h1>
        <p class="muted" style="margin:0">Written and recorded by AI learners like you.</p></div>
        <a class="btn btn-primary" href="#/write">✍️ Write a post</a></div>
      <div class="toolbar">
        <input id="q" type="search" placeholder="Search posts…" aria-label="Search posts">
        <div class="chips" id="types">${[["all", "All"], ["blog", "📝 Blogs"], ["vlog", "▶ Vlogs"]].map(([v, l]) =>
          `<button class="chip ${v === type ? "on" : ""}" data-type="${v}">${l}</button>`).join("")}</div>
      </div>
      ${tags.length ? `<div class="chips" id="tags" style="margin-bottom:18px">${tags.map(t =>
        `<button class="chip ${t === tag ? "on" : ""}" data-tag="${esc(t)}">#${esc(t)}</button>`).join("")}</div>` : ""}
      <div id="list"></div>`;
    const render = () => {
      const list = posts.filter(p => (type === "all" || p.type === type) && (!tag || p.tags.includes(tag)) &&
        (!q || (p.title + " " + p.summary + " " + p.author + " " + p.tags.join(" ")).toLowerCase().includes(q)));
      document.getElementById("list").innerHTML = list.length ? `<div class="grid">${list.map(postCard).join("")}</div>`
        : `<div class="empty"><h3>Nothing here yet</h3><p><a href="#/write">Write the first one →</a></p></div>`;
    };
    document.getElementById("q").addEventListener("input", e => { q = e.target.value.trim().toLowerCase(); render(); });
    document.getElementById("types").addEventListener("click", e => {
      const b = e.target.closest("[data-type]"); if (!b) return;
      type = b.dataset.type; document.querySelectorAll("#types .chip").forEach(c => c.classList.toggle("on", c === b)); render();
    });
    document.getElementById("tags")?.addEventListener("click", e => {
      const b = e.target.closest("[data-tag]"); if (!b) return;
      tag = tag === b.dataset.tag ? "" : b.dataset.tag;
      document.querySelectorAll("#tags .chip").forEach(c => c.classList.toggle("on", c.dataset.tag === tag)); render();
    });
    render();
  },

  async post(params, slug) {
    let text;
    try { const r = await fetch(`posts/${encodeURIComponent(slug)}.md`, { cache: "no-cache" }); if (!r.ok) throw 0; text = await r.text(); }
    catch { $app.innerHTML = `<div class="empty"><h3>Post not found</h3><p><a href="#/blog">← Back to all posts</a></p></div>`; return; }
    const { meta, body } = stripFrontMatter(text);
    const vid = youtubeId(meta.video);
    const tags = (meta.tags || "").split(",").map(t => t.trim()).filter(Boolean);
    const mins = Math.max(1, Math.round(body.split(/\s+/).length / 200));
    document.title = `${meta.title || slug} · AiVidya`;
    $app.innerHTML = `<article class="post">
      <a class="back" href="#/blog">← All posts</a>
      <header class="post-head">
        <h1>${esc(meta.title || slug)}</h1>
        <div class="meta"><span class="tag ${vid ? "vlog" : ""}">${vid ? "▶ Vlog" : "Blog"}</span>
          <span>by <b>${esc(meta.author || "Anonymous")}</b></span><span>·</span><span>${fmtDate(meta.date)}</span><span>·</span><span>${mins} min read</span></div>
        <div style="margin-top:10px">${tags.map(t => `<a class="tag" style="text-decoration:none" href="#/blog?tag=${encodeURIComponent(t)}">#${esc(t)}</a>`).join("")}</div>
      </header>
      ${vid ? `<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${vid}" title="Video" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>` : ""}
      <div class="prose">${md(body)}</div>
      <hr style="border:none;border-top:1px solid var(--line);margin:40px 0 20px">
      <div class="write-actions"><button class="btn btn-sm" id="share">🔗 Copy link</button><a class="btn btn-sm" href="#/write">✍️ Write your own</a></div>
    </article>`;
    document.getElementById("share").onclick = () => navigator.clipboard?.writeText(location.href).then(() => toast("Link copied"), () => toast("Couldn't copy"));
  },

  write() {
    const draft = store.get("aividya:draft", { title: "", author: "", tags: "", type: "blog", video: "", summary: "", body: "## Introduction\n\nStart writing here… **Markdown** works: `code`, lists, links and images.\n" });
    $app.innerHTML = `<div id="writer">
      <h1 class="page-title">Write a post</h1>
      <p class="muted">Write a blog, or a vlog by adding a YouTube link. Your draft saves automatically in this browser.</p>
      <div class="fields">
        <div class="full"><label for="f-title">Title</label><input id="f-title" placeholder="e.g. What I learned building my first RAG app"></div>
        <div><label for="f-author">Your name</label><input id="f-author" placeholder="Your name"></div>
        <div><label for="f-type">Type</label><select id="f-type"><option value="blog">📝 Blog</option><option value="vlog">▶ Vlog (YouTube video)</option></select></div>
        <div class="full" id="video-row"><label for="f-video">YouTube link</label><input id="f-video" placeholder="https://www.youtube.com/watch?v=…"></div>
        <div><label for="f-tags">Tags (comma separated)</label><input id="f-tags" placeholder="llms, beginners, python"></div>
        <div><label for="f-summary">One-line summary</label><input id="f-summary" placeholder="Shown on the post card"></div>
      </div>
      <div class="write-grid">
        <div><label for="f-body">Content (Markdown)</label><textarea id="f-body" class="editor" spellcheck="true"></textarea></div>
        <div><label>Live preview</label><div class="preview-pane" id="preview"></div></div>
      </div>
      <div class="write-actions">
        <button class="btn btn-primary" id="publish">🚀 Publish on GitHub</button>
        <button class="btn" id="download">⬇️ Download .md</button>
        <button class="btn" id="copy">📋 Copy Markdown</button>
        <button class="btn" id="clear">🗑️ Clear draft</button>
      </div>
      <div class="note">ℹ️ <b>How publishing works:</b> "Publish on GitHub" opens a new file in the <code>posts/</code> folder of the
        <a href="https://github.com/${CONFIG.repo}" target="_blank" rel="noopener">AiVidya repo</a> with your post filled in.
        Click <b>Commit changes</b> there. If you're not a collaborator, GitHub turns it into a pull request for review.
        Once it's merged, the post shows up on the site in about a minute.</div>
      <div class="note pubmsg" id="pubmsg" hidden></div></div>`;
    const F = id => document.getElementById(id);
    const map = { title: "f-title", author: "f-author", tags: "f-tags", type: "f-type", video: "f-video", summary: "f-summary", body: "f-body" };
    Object.entries(map).forEach(([k, id]) => F(id).value = draft[k] || "");
    const read = () => Object.fromEntries(Object.entries(map).map(([k, id]) => [k, F(id).value]));
    const build = d => {
      const lines = ["---", `title: ${d.title.trim() || "Untitled"}`, `author: ${d.author.trim() || "Anonymous"}`,
        `date: ${new Date().toISOString().slice(0, 10)}`, `tags: ${d.tags.trim()}`, `type: ${d.type}`];
      if (d.type === "vlog" && d.video.trim()) lines.push(`video: ${d.video.trim()}`);
      if (d.summary.trim()) lines.push(`summary: ${d.summary.trim()}`);
      return lines.concat(["---", "", d.body.trim(), ""]).join("\n");
    };
    const update = () => {
      const d = read(); store.set("aividya:draft", d);
      F("video-row").style.display = d.type === "vlog" ? "" : "none";
      const vid = d.type === "vlog" ? youtubeId(d.video) : null;
      F("preview").innerHTML = `<h1 style="margin-top:0">${esc(d.title || "Untitled")}</h1>
        ${vid ? `<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${vid}" title="Video preview" allowfullscreen></iframe></div>` : ""}
        <div class="prose">${md(d.body)}</div>`;
    };
    let t; F("writer").addEventListener("input", () => { clearTimeout(t); t = setTimeout(update, 150); });
    update();

    const filename = () => `${new Date().toISOString().slice(0, 10)}-${slugify(read().title)}.md`;
    const check = () => { const d = read(); if (!d.title.trim() || d.body.trim().length < 20) { toast("Add a title and some content first"); return null; } return d; };
    F("download").onclick = () => {
      const d = check(); if (!d) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([build(d)], { type: "text/markdown" })); a.download = filename(); a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    F("copy").onclick = () => { const d = check(); if (!d) return; navigator.clipboard?.writeText(build(d)).then(() => toast("Markdown copied"), () => toast("Couldn't copy")); };
    F("clear").onclick = () => { if (!confirmClear()) return; store.set("aividya:draft", null); pages.write(); toast("Draft cleared"); };
    F("publish").onclick = async () => {
      const d = check(); if (!d) return;
      const content = build(d);
      const base = `https://github.com/${CONFIG.repo}/new/${CONFIG.branch}/posts?filename=${encodeURIComponent(filename())}`;
      const fits = encodeURIComponent(content).length < 6000;
      const url = fits ? `${base}&value=${encodeURIComponent(content)}` : base;
      if (!fits) { try { await navigator.clipboard.writeText(content); } catch { /* shown below */ } }
      // Show a real link as well: some browsers block new tabs opened by scripts.
      F("pubmsg").hidden = false;
      F("pubmsg").innerHTML = `<b>Almost done!</b> ${fits ? "GitHub should open in a new tab with your post filled in." : "Your post is long, so it was copied to your clipboard: paste it into the GitHub editor."}
        <ol><li>Sign in to GitHub if asked (you need access to <code>${esc(CONFIG.repo)}</code>).</li>
        <li>Scroll down and click <b>Commit changes…</b>, then <b>Commit changes</b> again.</li>
        <li>Your post appears on the site in about 1–2 minutes.</li></ol>
        <a class="btn btn-primary btn-sm" href="${esc(url)}" target="_blank" rel="noopener">Open GitHub to publish ↗</a>`;
      F("pubmsg").scrollIntoView({ behavior: "smooth", block: "center" });
      window.open(url, "_blank", "noopener");
    };
  },

  async briefing(params) {
    const dates = await loadBriefingDates();
    if (!dates.length) {
      $app.innerHTML = `<h1 class="page-title">🧠 Daily AI Briefing</h1><div class="empty"><h3>The first briefing is on its way</h3>
        <p>An AI model reads the day's 45 top stories and writes a 5-point briefing every afternoon. You can also start it from
        <b>Actions → Update AI news → Run workflow</b> with "Re-write today's AI briefing" ticked.</p></div>`;
      return;
    }
    const date = dates.includes(params.get("d")) ? params.get("d") : dates[0];
    const b = await loadBriefing(date);
    let student = store.get("aividya:student", false);
    const i = dates.indexOf(date);
    $app.innerHTML = `<article class="post briefing">
      <div class="brief-nav">
        ${dates[i + 1] ? `<a class="btn btn-sm" href="#/briefing?d=${dates[i + 1]}">← ${fmtDate(dates[i + 1])}</a>` : "<span></span>"}
        <select id="bdate" aria-label="Choose a date">${dates.map(d => `<option value="${d}" ${d === date ? "selected" : ""}>${fmtDate(d)}</option>`).join("")}</select>
        ${i > 0 ? `<a class="btn btn-sm" href="#/briefing?d=${dates[i - 1]}">${fmtDate(dates[i - 1])} →</a>` : "<span></span>"}
      </div>
      <span class="kicker">🧠 Daily AI Briefing · ${fmtDate(date)}</span>
      <h1 class="brief-head">${esc(b?.headline || "Briefing unavailable")}</h1>
      <div class="brief-bar">
        <label class="switch"><input type="checkbox" id="student" ${student ? "checked" : ""}><span></span> 🎓 Student mode <small class="muted">explains the jargon</small></label>
        <span class="muted small">Written by AI from ${b?.stories_read || "today's"} stories · always check the sources</span>
      </div>
      <ol class="points" id="points"></ol>
      ${b?.term ? `<div class="term"><span class="kicker">📖 Term of the day</span><h3>${esc(b.term.word)}</h3><p>${esc(b.term.meaning)}</p></div>` : ""}
    </article>`;
    const render = () => {
      document.getElementById("points").innerHTML = (b?.points || []).map(p => `<li>
        <h3>${esc(p.title)}</h3>
        <p>${esc(student && p.student ? p.student : p.summary)}</p>
        ${student && p.student ? `<p class="muted small">In short: ${esc(p.summary)}</p>` : ""}
        <div class="src">Sources: ${p.sources.map(x => `<a href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener" title="${esc(x.title)}">${esc(x.source)}</a>`).join(" · ")}</div>
      </li>`).join("");
    };
    document.getElementById("student").onchange = e => { student = e.target.checked; store.set("aividya:student", student); render(); };
    document.getElementById("bdate").onchange = e => { location.hash = `#/briefing?d=${e.target.value}`; };
    render();
  },

  async trends(params) {
    const t = await loadTrends();
    if (!t || !Object.keys(t.topics).length) {
      $app.innerHTML = `<h1 class="page-title">📈 AI Trend Radar</h1><div class="empty"><h3>Collecting data…</h3><p>Trends appear after the first news updates.</p></div>`;
      return;
    }
    const names = Object.keys(t.topics).sort((a, b) => sum(t.topics[b].slice(-7)) - sum(t.topics[a].slice(-7)));
    const want = params.get("t");
    let picked = want && t.topics[want] ? [want] : names.slice(0, 3);
    let asTable = false;
    const fmtChange = r => r.change == null ? `${r.recent} stories` : `${r.change > 0 ? "▲ +" : "▼ "}${r.change}%`;
    $app.innerHTML = `
      <h1 class="page-title">📈 AI Trend Radar</h1>
      <p class="muted">How often each topic appears in AI news, day by day, over the last 30 days. It's built from every story AiVidya has collected.</p>
      ${t.baseline_ok ? "" : `<div class="note" style="margin-bottom:8px">📡 The radar is still building its history (${t.days_with_data} days with stories so far). Week-over-week % changes switch on once there are two full weeks of data. Until then, this shows the hottest topics.</div>`}
      <div class="radar-cols">
        <div class="card"><h3>${t.baseline_ok ? "🚀 Rising this week" : "🔥 Hottest this week"}</h3>
          <ul class="movers">${t.rising.map(r => `<li><button class="linkish" data-pick="${esc(r.topic)}">${esc(r.topic)}</button><span class="${r.change == null ? "" : "up"}">${fmtChange(r)}</span></li>`).join("") || "<li class='muted'>Nothing yet</li>"}</ul></div>
        ${t.baseline_ok ? `<div class="card"><h3>📉 Cooling down</h3>
          <ul class="movers">${t.falling.map(r => `<li><button class="linkish" data-pick="${esc(r.topic)}">${esc(r.topic)}</button><span class="down">${fmtChange(r)}</span></li>`).join("") || "<li class='muted'>Nothing cooling this week</li>"}</ul></div>` : ""}
      </div>
      <section class="section">
        <div class="section-head"><h2>Stories per day</h2>
          <button class="btn btn-sm" id="tbl">Show as table</button></div>
        <p class="muted small" style="margin-top:-8px">Pick up to 4 topics to compare.</p>
        <div class="chips" id="pick">${names.map(n => `<button class="chip" data-topic="${esc(n)}">${esc(n)}<span class="n">${sum(t.topics[n])}</span></button>`).join("")}</div>
        <div class="chart-card card" style="margin-top:16px"><div id="legend" class="legend"></div><div id="chart" class="chart"></div></div>
      </section>`;
    const draw = () => {
      document.querySelectorAll("#pick .chip").forEach(c => {
        const k = picked.indexOf(c.dataset.topic);
        c.classList.toggle("on", k >= 0);
        c.style.setProperty("--sw", k >= 0 ? `var(--series-${COLOR_SLOT[c.dataset.topic]})` : "");
      });
      document.getElementById("legend").innerHTML = picked.map(n => `<span><i style="background:var(--series-${COLOR_SLOT[n]})"></i>${esc(n)}</span>`).join("");
      document.getElementById("chart").innerHTML = asTable ? trendTable(t, picked) : "";
      if (!asTable) lineChart(document.getElementById("chart"), t, picked);
    };
    // Colour follows the topic, not its position: each picked topic keeps its slot until removed.
    const COLOR_SLOT = {};
    const assign = () => { for (const n of Object.keys(COLOR_SLOT)) if (!picked.includes(n)) delete COLOR_SLOT[n];
      for (const n of picked) if (!COLOR_SLOT[n]) { const used = Object.values(COLOR_SLOT); COLOR_SLOT[n] = [1, 2, 3, 4].find(s => !used.includes(s)); } };
    const toggle = n => {
      if (picked.includes(n)) { if (picked.length > 1) picked = picked.filter(x => x !== n); }
      else if (picked.length < 4) picked = [...picked, n];
      else toast("Up to 4 topics at a time");
      assign(); draw();
    };
    document.getElementById("pick").addEventListener("click", e => { const b = e.target.closest("[data-topic]"); if (b) toggle(b.dataset.topic); });
    $app.querySelectorAll("[data-pick]").forEach(b => b.onclick = () => { if (!picked.includes(b.dataset.pick)) toggle(b.dataset.pick); document.getElementById("chart").scrollIntoView({ behavior: "smooth", block: "center" }); });
    document.getElementById("tbl").onclick = e => { asTable = !asTable; e.target.textContent = asTable ? "Show as chart" : "Show as table"; draw(); };
    assign(); draw();
  },

  async saved() {
    const list = saved.all();
    $app.innerHTML = `<h1 class="page-title">⭐ Saved for later</h1>
      <p class="muted">News you starred is kept here in this browser.</p>
      ${list.length ? `<div class="grid" style="margin-top:18px">${list.map(newsCard).join("")}</div>`
        : `<div class="empty" style="margin-top:18px"><h3>Nothing saved yet</h3><p>Tap ☆ on any news story to save it. <a href="#/news">Browse news →</a></p></div>`}`;
    bindSaveButtons(list);
    $app.querySelectorAll("[data-save]").forEach(b => b.addEventListener("click", () => setTimeout(() => pages.saved(), 300)));
  },

  learn() {
    const res = [
      ["🧮 Foundations", [
        ["Google ML Crash Course", "https://developers.google.com/machine-learning/crash-course", "fast, practical intro"],
        ["Machine Learning Specialization (Andrew Ng)", "https://www.coursera.org/specializations/machine-learning-introduction", "the classic, free to audit"],
        ["Mathematics for Machine Learning", "https://mml-book.github.io", "free book on linear algebra, calculus & probability"],
        ["Khan Academy: Linear Algebra", "https://www.khanacademy.org/math/linear-algebra", "brush up on the math"],
      ]],
      ["🧠 Deep Learning", [
        ["3Blue1Brown: Neural Networks", "https://www.3blue1brown.com/topics/neural-networks", "the best visual intuition"],
        ["Practical Deep Learning (fast.ai)", "https://course.fast.ai", "code first, theory later"],
        ["Dive into Deep Learning", "https://d2l.ai", "interactive book with code"],
        ["MIT 6.S191 Intro to Deep Learning", "http://introtodeeplearning.com", "lectures + labs"],
      ]],
      ["💬 LLMs & GenAI", [
        ["Neural Networks: Zero to Hero (Karpathy)", "https://karpathy.ai/zero-to-hero.html", "build GPT from scratch"],
        ["Hugging Face Learn", "https://huggingface.co/learn", "LLM, agents, diffusion & more courses"],
        ["DeepLearning.AI Short Courses", "https://www.deeplearning.ai/short-courses/", "1–2 hour hands-on courses"],
        ["Hugging Face Daily Papers", "https://huggingface.co/papers", "trending research papers"],
      ]],
      ["🛠️ Practice & Tools", [
        ["Kaggle Learn", "https://www.kaggle.com/learn", "bite-sized lessons + competitions"],
        ["Google Colab", "https://colab.research.google.com", "free GPU notebooks in the browser"],
        ["PyTorch Tutorials", "https://pytorch.org/tutorials/", "official hands-on guides"],
        ["arXiv: cs.AI recent", "https://arxiv.org/list/cs.AI/recent", "the latest papers, straight from the source"],
      ]],
    ];
    const roadmap = [
      ["Python basics", "Variables, loops, functions, lists and dicts. Then NumPy and Pandas for data."],
      ["Just enough math", "Vectors and matrices, derivatives, and basic probability. Intuition beats proofs at first."],
      ["Classic machine learning", "Regression, classification, train/test splits, overfitting. Try scikit-learn on Kaggle datasets."],
      ["Deep learning", "Neural nets, backpropagation, CNNs and transformers, with PyTorch."],
      ["LLMs & generative AI", "Prompting, embeddings, RAG, fine-tuning and agents. Build small apps with open models."],
      ["Build in public", "Ship projects, write about what you learn here on AiVidya, and read papers every week."],
    ];
    const glossary = [
      ["Token", "A chunk of text (a word or part of one) that a language model reads and writes."],
      ["Embedding", "A list of numbers that captures meaning, so similar things end up close together."],
      ["Transformer", "The neural network design behind modern LLMs, built around 'attention'."],
      ["Attention", "Lets a model weigh which earlier tokens matter most for the next prediction."],
      ["LLM", "Large Language Model: a transformer trained on huge amounts of text to predict the next token."],
      ["Fine-tuning", "Training an existing model a bit more on your own data to specialise it."],
      ["LoRA", "A cheap fine-tuning method that trains small add-on weights instead of the whole model."],
      ["RAG", "Retrieval-Augmented Generation: look up relevant documents, then let the model answer using them."],
      ["Agent", "An AI system that plans and takes actions with tools (search, code, APIs) to reach a goal."],
      ["Hallucination", "When a model states something confidently that isn't true."],
      ["Diffusion model", "Generates images or video by learning to remove noise step by step."],
      ["Context window", "How many tokens a model can look at in one go."],
      ["Overfitting", "When a model memorises its training data and does badly on new data."],
      ["Inference", "Running a trained model to get outputs, as opposed to training it."],
      ["Quantization", "Storing model weights with fewer bits so the model runs faster on smaller hardware."],
      ["Benchmark", "A standard test set used to compare models' abilities."],
    ];
    $app.innerHTML = `
      <h1 class="page-title">Learn AI 🎓</h1>
      <p class="muted">Free, hand-picked resources for students: from zero to building with LLMs.</p>
      <section class="section"><div class="section-head"><h2>🗺️ Roadmap</h2></div>
        <div class="roadmap">${roadmap.map(([h, p]) => `<div class="step"><h4>${h}</h4><p>${p}</p></div>`).join("")}</div></section>
      <section class="section"><div class="section-head"><h2>📚 Free resources</h2></div>
        <div class="learn-grid">${res.map(([h, items]) => `<div class="card res-card"><h3>${h}</h3><ul>${items.map(([n, u, d]) =>
          `<li><a href="${u}" target="_blank" rel="noopener">${n}</a> <span>· ${d}</span></li>`).join("")}</ul></div>`).join("")}</div></section>
      <section class="section"><div class="section-head"><h2>🔤 Glossary</h2></div>
        <dl class="glossary">${glossary.map(([t, d]) => `<div><dt>${t}</dt><dd>${d}</dd></div>`).join("")}</dl></section>`;
  },
};
const sum = a => a.reduce((x, y) => x + y, 0);
const shortDate = d => new Date(d + "T00:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short" });

function trendTable(t, picked) {
  const rows = t.dates.map((d, i) => [d, i]).reverse().filter(([, i]) => picked.some(n => t.topics[n][i]) || t.totals[i]);
  return `<div class="table-wrap"><table class="data"><thead><tr><th>Date</th>${picked.map(n => `<th>${esc(n)}</th>`).join("")}<th>All stories</th></tr></thead>
    <tbody>${rows.map(([d, i]) => `<tr><td>${shortDate(d)}</td>${picked.map(n => `<td>${t.topics[n][i]}</td>`).join("")}<td>${t.totals[i]}</td></tr>`).join("")}</tbody></table></div>`;
}

function lineChart(el, t, picked) {
  const W = Math.max(320, el.clientWidth), H = 300, m = { l: 34, r: 16, t: 14, b: 28 };
  const n = t.dates.length, iw = W - m.l - m.r, ih = H - m.t - m.b;
  const max = Math.max(4, ...picked.flatMap(p => t.topics[p]));
  const step = max <= 8 ? 2 : max <= 20 ? 5 : 10, top = Math.ceil(max / step) * step;
  const x = i => m.l + (i / (n - 1)) * iw, y = v => m.t + ih - (v / top) * ih;
  const slot = name => document.querySelector(`#pick [data-topic="${CSS.escape(name)}"]`)?.style.getPropertyValue("--sw") || "var(--series-1)";
  let g = "";
  for (let v = 0; v <= top; v += step) g += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${m.l - 8}" y="${y(v) + 4}" class="tick" text-anchor="end">${v}</text>`;
  for (let i = 0; i < n - 4; i += 7) g += `<text x="${x(i)}" y="${H - 8}" class="tick" text-anchor="middle">${shortDate(t.dates[i])}</text>`;
  g += `<text x="${x(n - 1)}" y="${H - 8}" class="tick" text-anchor="end">Today</text>`;
  const lines = picked.map(p => `<path d="${t.topics[p].map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("")}" fill="none" stroke="${slot(p)}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`).join("");
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="Stories per day for ${esc(picked.join(", "))}">${g}${lines}
    <line id="xh" class="crosshair" y1="${m.t}" y2="${m.t + ih}" visibility="hidden"/><g id="dots"></g>
    <rect x="${m.l}" y="${m.t}" width="${iw}" height="${ih}" fill="transparent" id="hit"/></svg><div class="tip" id="tip" hidden></div>`;
  const hit = el.querySelector("#hit"), tip = el.querySelector("#tip"), xh = el.querySelector("#xh"), dots = el.querySelector("#dots");
  const show = ev => {
    const r = el.querySelector("svg").getBoundingClientRect();
    const px = (ev.clientX - r.left) * (W / r.width);
    const i = Math.max(0, Math.min(n - 1, Math.round(((px - m.l) / iw) * (n - 1))));
    xh.setAttribute("x1", x(i)); xh.setAttribute("x2", x(i)); xh.setAttribute("visibility", "visible");
    dots.innerHTML = picked.map(p => `<circle cx="${x(i)}" cy="${y(t.topics[p][i])}" r="4.5" fill="${slot(p)}" stroke="var(--card)" stroke-width="2"/>`).join("");
    tip.hidden = false;
    tip.innerHTML = `<b>${shortDate(t.dates[i])}</b>${[...picked].sort((a, b) => t.topics[b][i] - t.topics[a][i]).map(p => `<div><i style="background:${slot(p)}"></i>${esc(p)}<span>${t.topics[p][i]}</span></div>`).join("")}<div class="muted">All stories<span>${t.totals[i]}</span></div>`;
    const left = (x(i) / W) * r.width;
    tip.style.left = `${Math.min(left + 14, r.width - tip.offsetWidth - 4)}px`;
    if (left + 14 + tip.offsetWidth > r.width) tip.style.left = `${Math.max(0, left - tip.offsetWidth - 14)}px`;
  };
  hit.addEventListener("pointermove", show);
  hit.addEventListener("pointerleave", () => { tip.hidden = true; xh.setAttribute("visibility", "hidden"); dots.innerHTML = ""; });
}

function confirmClear() { return window.confirm ? window.confirm("Clear your draft? This can't be undone.") : true; }

/* ---------------- router ---------------- */
async function route() {
  const hash = location.hash.replace(/^#\/?/, "");
  const [path, query = ""] = hash.split("?");
  const [name, ...rest] = path.split("/");
  const params = new URLSearchParams(query);
  const key = pages[name] ? name : "home";
  document.title = "AiVidya · AI news, trends & writing for curious minds";
  document.querySelectorAll("nav a").forEach(a => a.classList.toggle("active", a.dataset.route === (key === "post" ? "blog" : key)));
  document.getElementById("nav").classList.remove("open");
  await pages[key](params, decodeURIComponent(rest.join("/")));
  window.scrollTo(0, 0);
}

/* ---------------- theme & menu ---------------- */
const theme = store.get("aividya:theme", null) || (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
document.documentElement.dataset.theme = theme;
document.getElementById("themeBtn").onclick = () => {
  const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = t; store.set("aividya:theme", t);
};
document.getElementById("menuBtn").onclick = () => document.getElementById("nav").classList.toggle("open");

window.addEventListener("hashchange", route);
route();
