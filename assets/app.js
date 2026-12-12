/* AiVidya: a static single-page site. Routes live in the URL hash (#/news, #/post/slug …). */
const CONFIG = {
  repo: "lakshuki63/AiVidya",   // GitHub "owner/name" used by the Publish button
  branch: "main",
};

const $app = document.getElementById("app");
const state = { news: null, posts: null };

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
    <div class="meta"><span class="source">${esc(a.source)}</span><span>·</span><span>${timeAgo(a.published) || esc(a.category || "")}</span></div>
    <h3><a href="${esc(safeUrl(a.url))}" target="_blank" rel="noopener">${esc(a.title)}</a></h3>
    ${a.summary ? `<p>${esc(a.summary)}</p>` : ""}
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
    const [news, posts] = await Promise.all([loadNews(), loadPosts()]);
    const top = news.articles.slice(0, 6);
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
          <p class="muted small" style="margin:12px 0 0">${news.updated ? `Updated ${timeAgo(news.updated)}` : "Updates 3× daily"}</p>
        </div>
      </section>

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
      <p class="muted">${news.updated ? `Last updated ${timeAgo(news.updated)} · ` : ""}From ${(news.sources_ok || []).length || "11"} sources, refreshed 3× a day.</p>
      <div class="chips" id="topics">${news.trending.map(t =>
        `<button class="chip ${t.topic === topic ? "on" : ""}" data-topic="${esc(t.topic)}">🔥 ${esc(t.topic)}<span class="n">${t.count}</span></button>`).join("")}</div>
      <div class="toolbar">
        <input id="q" type="search" placeholder="Search headlines…" aria-label="Search news">
        <div class="chips" id="cats">${cats.map(c => `<button class="chip ${c === cat ? "on" : ""}" data-cat="${esc(c)}">${esc(c)}</button>`).join("")}</div>
      </div>
      <div id="list"></div>`;
    const render = () => {
      const list = news.articles.filter(a =>
        (cat === "All" || a.category === cat) &&
        (!topic || (a.topics || []).includes(topic)) &&
        (!q || (a.title + " " + a.summary + " " + a.source).toLowerCase().includes(q)));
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
        Once it's merged, the post shows up on the site in about a minute.</div></div>`;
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
      if (encodeURIComponent(content).length < 6000) {
        window.open(`${base}&value=${encodeURIComponent(content)}`, "_blank", "noopener");
      } else {
        // Very long posts don't fit in a URL: copy to clipboard and let the writer paste.
        try { await navigator.clipboard.writeText(content); toast("Long post copied: paste it into GitHub"); } catch { toast("Use 'Copy Markdown', then paste into GitHub"); }
        window.open(base, "_blank", "noopener");
      }
    };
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
