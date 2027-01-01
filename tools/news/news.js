// お知らせページ用：ヘッダーのスマホメニューと「BACK TO TOP」
(() => {
  const hd = document.getElementById("hd"), nav = document.getElementById("nav"), mtg = document.getElementById("mtg");
  const setMenu = open => {
    nav.classList.toggle("open", open);
    hd.classList.toggle("mo", open);
    mtg.setAttribute("aria-expanded", String(open));
    mtg.setAttribute("aria-label", open ? "メニューを閉じる" : "メニューを開く");
    document.body.style.overflow = open ? "hidden" : "";
    if (open) nav.querySelector("a").focus();
  };
  if (hd && nav && mtg) {
    mtg.addEventListener("click", () => setMenu(mtg.getAttribute("aria-expanded") !== "true"));
    nav.addEventListener("click", e => { if (e.target.closest("a")) setMenu(false); });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && nav.classList.contains("open")) { setMenu(false); mtg.focus(); } });
    matchMedia("(min-width:821px)").addEventListener("change", e => { if (e.matches) setMenu(false); });
  }
  const prog = document.getElementById("prog");
  const onScroll = () => {
    if (hd) hd.classList.toggle("sc", scrollY > 40);
    const max = document.documentElement.scrollHeight - innerHeight;
    if (prog) prog.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`;
  };
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();
  const top = document.getElementById("totop");
  if (top) top.addEventListener("click", () => scrollTo({ top: 0 }));
  const yr = document.getElementById("yr");
  if (yr) yr.textContent = new Date().getFullYear();
})();
