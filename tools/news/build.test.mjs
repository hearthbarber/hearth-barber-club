import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { articlePage, bodyHtml, categoryName, injectTop, jstDate, listPage, normalize, readShell } from "./build.mjs";

const read = p => readFile(new URL(p, import.meta.url), "utf8");
const index = await read("../../index.html");
const items = normalize(JSON.parse(await read("./sample.json")).contents);
const shell = readShell(index);

test("新しい順に並び、下書きは除外される", () => {
  assert.deepEqual(items.map(n => n.id), ["sample-1", "sample-2", "sample-3", "sample-4"]);
});
test("トップは最新3件だけ。既存部分は変わらない", () => {
  const html = injectTop(index, items);
  assert.equal(html.match(/<li><a href="news\//g).length, 3);
  const restored = html.replace(/<!-- NEWS & UPDATES（自動生成） -->[\s\S]*?<\/section>\n\n  /, "").replace('<link rel="stylesheet" href="news/news.css">\n', "");
  assert.equal(restored, index);
});
test("0件なら、トップは元のまま・一覧は案内文", () => {
  assert.equal(injectTop(index, []), index);
  assert.match(listPage(shell, []), /現在、お知らせはありません/);
});
test("日付は日本時間", () => assert.equal(jstDate("2026-12-15T15:30:00.000Z").text, "2026.12.16"));
test("categoryは3種類の形式に対応", () => {
  assert.equal(categoryName(["A", "B"]), "A / B");
  assert.equal(categoryName({ id: "x", name: "C" }), "C");
  assert.equal(categoryName(undefined), "");
});
test("テキストの本文はエスケープして段落にする", () => assert.equal(bodyHtml("a & b\nc\n\nd"), "<p>a &amp; b<br>c</p>\n<p>d</p>"));
test("写真なしの記事に写真枠を出さない", () => {
  assert.match(articlePage(shell, items[0]), /class="art-img"/);
  assert.doesNotMatch(articlePage(shell, items[1]), /class="art-img"/);
});
test("記事ページの予約リンクとメニューはトップと同じ行き先", () => {
  const html = articlePage(shell, items[0]);
  const url = index.match(/reservationUrl: "([^"]+)"/)[1];
  assert.ok(html.includes(`data-href="reservationUrl" href="${url}"`));
  assert.ok(html.includes('href="../../#menu"'));
  assert.doesNotMatch(html, /href="#"/);
});
test("titleが無い時は分かるエラーで止まる", () => assert.throws(() => normalize([{ id: "a", publishedAt: "2026-01-01T00:00:00Z" }]), /title/));
