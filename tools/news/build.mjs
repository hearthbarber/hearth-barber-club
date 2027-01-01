// microCMS のお知らせを取得し、公開用サイトを _site/ に書き出す。
//   node tools/news/build.mjs            本番（環境変数 MICROCMS_SERVICE_ID / MICROCMS_API_KEY が必要）
//   node tools/news/build.mjs --sample   見本の記事で書き出す（確認用。本番では使わない）
// index.html は書き換えない。公開用のコピーにだけお知らせ欄を差し込む。
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const OUT = path.join(ROOT, "_site");
const ENDPOINT = "news";
const TOP_COUNT = 3;
const NOT_PUBLISHED = new Set(["_site", "tools", "node_modules", "README.md"]); // 公開しないもの（.で始まるものも除外）

/* ---------- 小物 ---------- */
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ARROW = '<i class="arw" aria-hidden="true"></i>';

export function jstDate(iso) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(new Date(iso)).map(x => [x.type, x.value]));
  return { text: `${p.year}.${p.month}.${p.day}`, attr: `${p.year}-${p.month}-${p.day}` };
}

// category はテキスト・セレクト（配列）・コンテンツ参照のどれでも読めるようにする
export function categoryName(v) {
  if (Array.isArray(v)) return v.map(categoryName).filter(Boolean).join(" / ");
  if (v && typeof v === "object") return String(v.name ?? v.title ?? v.category ?? "");
  return v == null ? "" : String(v);
}

// body はリッチエディタ（HTML）でもテキストエリアでもよい
export function bodyHtml(v) {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) return "";
  if (/<\/?[a-z][^>]*>/i.test(s)) return s;
  return s.split(/\r?\n\s*\r?\n/).map(p => `<p>${esc(p.trim()).replace(/\r?\n/g, "<br>")}</p>`).join("\n");
}
const plain = html => html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

/* ---------- microCMS ---------- */
async function fetchNews() {
  const id = (process.env.MICROCMS_SERVICE_ID || "").trim(), key = (process.env.MICROCMS_API_KEY || "").trim();
  if (!id || !key) throw new Error("microCMSの接続情報がありません。GitHubの Settings → Secrets and variables → Actions で、Variables の MICROCMS_SERVICE_ID と Secrets の MICROCMS_API_KEY を確認してください。");
  if (!/^[a-z0-9-]+$/i.test(id)) throw new Error("MICROCMS_SERVICE_ID には、https://〇〇.microcms.io の〇〇の部分だけを入れてください。");
  const all = [], limit = 100;
  for (let offset = 0; ; offset += limit) {
    const url = `https://${id}.microcms.io/api/v1/${ENDPOINT}?limit=${limit}&offset=${offset}&orders=-publishedAt`;
    const res = await fetch(url, { headers: { "X-MICROCMS-API-KEY": key }, signal: AbortSignal.timeout(30000) });
    if (!res.ok) {
      const hint = { 401: "APIキーが正しいか確認してください。", 403: "APIキーの権限で GET が有効か確認してください。", 404: `サービスIDと、エンドポイント名「${ENDPOINT}」を確認してください。` }[res.status] || "時間をおいて再実行してください。";
      throw new Error(`microCMSから取得できませんでした（${res.status}）。${hint}`);
    }
    const data = await res.json();
    if (!Array.isArray(data.contents)) throw new Error(`「${ENDPOINT}」がリスト形式のAPIではありません。microCMSのAPI設定を確認してください。`);
    all.push(...data.contents);
    if (!data.contents.length || all.length >= data.totalCount) return all;
  }
}

export function normalize(raw) {
  const out = [];
  let unpublished = 0;
  for (const r of raw) {
    if (!r.publishedAt) { unpublished++; continue; } // 未公開の下書きは絶対に出さない
    if (!/^[\w-]+$/.test(r.id)) throw new Error(`記事のID「${r.id}」はURLに使えません。`);
    if (typeof r.title !== "string" || !r.title.trim()) throw new Error(`記事 ${r.id} に title がありません。microCMSのフィールドIDが「title」か確認してください。`);
    const img = Array.isArray(r.image) ? r.image[0] : r.image;
    out.push({
      id: r.id, title: r.title.trim(), at: r.publishedAt, date: jstDate(r.publishedAt),
      category: categoryName(r.category), body: bodyHtml(r.body),
      image: img && typeof img === "object" && /^https:\/\//.test(img.url || "") ? img : null,
    });
  }
  out.sort((a, b) => new Date(b.at) - new Date(a.at));
  // ログは公開されるので、記事の中身は出さず、件数とフィールドの状態だけを出す
  console.log(`お知らせ：公開中 ${out.length}件${unpublished ? `（未公開 ${unpublished}件は除外）` : ""}`);
  for (const f of ["title", "body", "image", "category", "publishedAt"]) {
    const vals = raw.map(r => r[f]).filter(v => v != null && v !== "");
    const kind = vals.length ? (Array.isArray(vals[0]) ? "配列" : typeof vals[0] === "object" ? "オブジェクト" : "文字列") : "値なし";
    console.log(`  ${f}: ${vals.length}/${raw.length}件に値あり（${kind}）`);
    if (raw.length && !vals.length && f !== "image") console.log(`::warning::すべての記事で「${f}」が空です。microCMSのフィールドIDが「${f}」か確認してください。`);
  }
  return out;
}

/* ---------- HTML ---------- */
const rows = (items, base) => `<ul class="nlist">
${items.map(n => `  <li><a href="${base}${n.id}/"><time class="nd" datetime="${n.date.attr}">${n.date.text}</time><span class="nc">${esc(n.category)}</span><span class="nt">${esc(n.title)}</span>${ARROW}</a></li>`).join("\n")}
</ul>`;

export function topSection(items) {
  if (!items.length) return ""; // 公開中の記事が無い時は欄ごと出さない
  return `<!-- NEWS & UPDATES（自動生成） -->
  <section class="band news" id="news" aria-labelledby="news-h">
    <div class="wrap grid">
      <h2 class="label rv" id="news-h" lang="en">NEWS &amp; UPDATES</h2>
      <div class="news-main rv">
${rows(items.slice(0, TOP_COUNT), "news/")}
        <div class="news-more"><a class="tlink" href="news/">VIEW ALL ${ARROW}</a></div>
      </div>
    </div>
  </section>

  `;
}

export function injectTop(html, items) {
  if (!html.includes("</head>")) throw new Error("index.html に </head> がありません。");
  const section = topSection(items);
  if (!section) return html;
  // 差し込む位置：WHY HEARTH の前。見つからなければ最後の予約案内の前、それも無ければ </main> の前
  const anchor = [/<!-- 3\. WHY HEARTH -->/, /<section class="band why"/, /<section class="final"/, /<\/main>/].find(a => a.test(html));
  if (!anchor) throw new Error("index.html にお知らせ欄を差し込む場所が見つかりません。");
  return html.replace(anchor, m => section + m).replace("</head>", () => '<link rel="stylesheet" href="news/news.css">\n</head>');
}

// 共通のヘッダー・フッター・配色は index.html から取り出す（予約URLなどを二重に管理しないため）
export function readShell(html) {
  const pick = (re, name) => { const m = html.match(re); if (!m) throw new Error(`index.html の${name}が見つかりません。`); return m[0]; };
  const setting = k => html.match(new RegExp(`\\b${k}\\s*:\\s*"([^"]*)"`))?.[1] || "";
  const resolve = (part, up) => part
    .replace(/<a\b[^>]*>/g, tag => {
      const key = tag.match(/data-href="(\w+)"/)?.[1], url = key && setting(key);
      return url ? tag.replace(/(\s)href="[^"]*"/, (_, s) => `${s}href="${esc(url)}"`) : tag;
    })
    .replace(/(\s)href="#top"/g, (_, s) => `${s}href="${up}"`)
    .replace(/(\s)href="#([^"]+)"/g, (_, s, h) => `${s}href="${up}#${h}"`);
  const header = pick(/<header class="hd"[\s\S]*?<\/header>/, "ヘッダー");
  const footer = pick(/<footer class="ft"[\s\S]*?<\/footer>/, "フッター");
  return {
    style: pick(/<style>[\s\S]*?<\/style>/, "スタイル"),
    fonts: (html.match(/<link[^>]+fonts\.(?:googleapis|gstatic)\.com[^>]*>/g) || []).join("\n"),
    siteUrl: setting("siteUrl").replace(/\/?$/, "/"),
    header: up => resolve(header, up), footer: up => resolve(footer, up),
  };
}

function page(shell, { up, url, title, desc, ogImage, type, main }) {
  const abs = shell.siteUrl + url;
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}｜HEARTH BARBER CLUB</title>
<meta name="description" content="${esc(desc)}">
<meta name="theme-color" content="#0f1110">
<link rel="canonical" href="${esc(abs)}">
<meta property="og:url" content="${esc(abs)}">
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="HEARTH BARBER CLUB">
<meta property="og:title" content="${esc(title)}｜HEARTH BARBER CLUB">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(ogImage || shell.siteUrl + "og.jpg")}">
<meta property="og:locale" content="ja_JP">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/png" href="${up}favicon.png">
<link rel="apple-touch-icon" href="${up}apple-touch-icon.png">
${shell.fonts}
${shell.style}
<link rel="stylesheet" href="${up}news/news.css">
</head>
<body>
<a class="skip" href="#main">本文へスキップ</a>
${shell.header(up)}
<main id="main" class="npage">
  <div class="wrap">
${main}
  </div>
</main>
${shell.footer(up)}
<script src="${up}news/news.js"></script>
</body>
</html>
`;
}

export const listPage = (shell, items) => page(shell, {
  up: "../", url: "news/", type: "website", title: "NEWS & UPDATES", desc: "調布・布田のバーバー HEARTH BARBER CLUB からのお知らせ一覧。",
  main: `<h1 class="npage-h" lang="en">News &amp; Updates</h1>
${items.length ? rows(items, "") : '<p class="nempty">現在、お知らせはありません。</p>'}`,
});

const sized = (url, w) => { const u = new URL(url); u.searchParams.set("w", w); u.searchParams.set("fm", "webp"); return u.href; };
function figure(img) {
  const onCdn = new URL(img.url).hostname === "images.microcms-assets.io";
  const max = img.width || 1600, ws = [640, 1040, 1520].filter(w => w < max);
  const set = onCdn && ws.length ? ` srcset="${esc([...ws, Math.min(max, 2000)].map(w => `${sized(img.url, w)} ${w}w`).join(", "))}" sizes="(max-width:820px) 90vw, 760px"` : "";
  const dim = img.width && img.height ? ` width="${Number(img.width)}" height="${Number(img.height)}"` : "";
  return `<figure class="art-img"><img src="${esc(onCdn ? sized(img.url, Math.min(max, 1520)) : img.url)}"${set}${dim} alt="${esc(img.alt || "")}" decoding="async"></figure>`;
}

export const articlePage = (shell, n) => page(shell, {
  up: "../../", url: `news/${n.id}/`, type: "article", title: n.title, desc: plain(n.body).slice(0, 110) || n.title, ogImage: n.image?.url,
  main: `<article class="art">
  <p class="art-meta"><time class="nd" datetime="${n.date.attr}">${n.date.text}</time>${n.category ? `<span class="nc">${esc(n.category)}</span>` : ""}</p>
  <h1>${esc(n.title)}</h1>
  ${n.image ? figure(n.image) : ""}
  ${n.body ? `<div class="art-body">${n.body}</div>` : ""}
  <p class="art-back"><a class="tlink" href="../">ALL NEWS ${ARROW}</a></p>
</article>`,
});

/* ---------- 書き出し ---------- */
async function main() {
  const sample = process.argv.includes("--sample");
  if (sample) console.log("見本の記事で書き出します（本番では使われません）");
  const raw = sample ? JSON.parse(await readFile(path.join(HERE, "sample.json"), "utf8")).contents : await fetchNews();
  const items = normalize(raw);
  const index = await readFile(path.join(ROOT, "index.html"), "utf8");
  const shell = readShell(index);

  await rm(OUT, { recursive: true, force: true });
  await mkdir(path.join(OUT, "news"), { recursive: true });
  for (const name of await readdir(ROOT)) {
    if (name.startsWith(".") || NOT_PUBLISHED.has(name)) continue;
    await cp(path.join(ROOT, name), path.join(OUT, name), { recursive: true });
  }
  await writeFile(path.join(OUT, "index.html"), injectTop(index, items));
  await cp(path.join(HERE, "news.css"), path.join(OUT, "news/news.css"));
  await cp(path.join(HERE, "news.js"), path.join(OUT, "news/news.js"));
  await writeFile(path.join(OUT, "news/index.html"), listPage(shell, items));
  for (const n of items) {
    await mkdir(path.join(OUT, "news", n.id), { recursive: true });
    await writeFile(path.join(OUT, "news", n.id, "index.html"), articlePage(shell, n));
  }
  console.log(`書き出し完了：トップ ${Math.min(items.length, TOP_COUNT)}件 / 一覧 ${items.length}件`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(e => { console.log(`::error::${e.message}`); process.exit(1); });
}
