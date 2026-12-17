"use strict";
/* Computing Career flipbook — static, no dependencies.
   Pages: pages/page-001.webp … (1 = front cover, last = back cover), lazy-loaded.
   All book data comes from config.json so a new edition only needs new page
   images + updated totalPages / printedPageOffset / chapterStarts. */
const $ = (id) => document.getElementById(id);
const els = {
  stage: $("stage"), wrap: $("bookWrap"), book: $("book"), spread: $("spread"),
  leafLayer: $("leafLayer"), prev: $("btnPrev"), next: $("btnNext"),
  label: $("pageLabel"), input: $("pageInput"), fill: $("progressFill"),
  toc: $("toc"), tocList: $("tocList"), overlay: $("tocOverlay"),
  zoomLabel: $("zoomLabel"),
};
const bn = (n) => String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[d]);

let cfg = null;
let current = 1;          // first visible PDF/file page (1-based)
let animating = false;
let zoom = 1, panX = 0, panY = 0;
const imgCache = new Map(); // page -> HTMLImageElement (preload / error state)

const isSpread = () => window.innerWidth >= 900;
const total = () => cfg.totalPages;
const pageUrl = (p) =>
  cfg.pagePattern.replace("{page}", String(p).padStart(cfg.pagePad || 3, "0"));
/* Bundle loader: pages may be packed into bundle .bin files (fewer uploads);
   falls back to individual page files when no manifest is present. */
let bundleManifest = null;
const bundleCache = new Map(), blobCache = new Map();
let cloudUrls = null; // signed URLs for platform (Supabase) books
async function pageBlobUrl(p) {
  if (cloudUrls) return cloudUrls[p - 1];
  if (blobCache.has(p)) return blobCache.get(p);
  if (!bundleManifest) return pageUrl(p);
  const b = bundleManifest.bundles.find((x) => x.entries.some((e) => e[0] === p));
  if (!b) return pageUrl(p);
  if (!bundleCache.has(b.file))
    bundleCache.set(b.file, fetch(cfg._base + b.file).then((r) => r.arrayBuffer()));
  const buf = await bundleCache.get(b.file);
  const e = b.entries.find((x) => x[0] === p);
  const url = URL.createObjectURL(new Blob([buf.slice(e[1], e[1] + e[2])], { type: "image/webp" }));
  blobCache.set(p, url);
  return url;
}
function setImg(img, p) { pageBlobUrl(p).then((u) => { img.src = u; }).catch(() => { img.src = pageUrl(p); }); }
const printedOf = (pdfPage) => pdfPage - (cfg.printedPageOffset || 0);
const pdfOfPrinted = (printed) => printed + (cfg.printedPageOffset || 0);

/* ---------- layout ---------- */
function pageSize() {
  const availW = els.stage.clientWidth - (isSpread() ? 116 : 12);
  const availH = els.stage.clientHeight - 14;
  const ratio = 0.7071; // A5
  let h = availH, w = h * ratio;
  const maxW = isSpread() ? availW / 2 : availW;
  if (w > maxW) { w = maxW; h = w / ratio; }
  return { w: Math.floor(w), h: Math.floor(h) };
}
function visiblePages(p = current) {
  if (!isSpread()) return [p];
  if (p === 1 || p === total()) return [p];
  return [p, Math.min(p + 1, total())];
}
function normalize(p) {
  p = Math.max(1, Math.min(total(), Math.round(p) || 1));
  if (isSpread() && p !== 1 && p !== total() && p % 2 === 1) p -= 1; // left page is even
  return p;
}
function stepTarget(dir) {
  if (!isSpread()) return Math.max(1, Math.min(total(), current + dir));
  if (dir > 0) return current === 1 ? 2 : Math.min(total(), current + 2);
  return current === 2 ? 1 : Math.max(1, current - 2);
}

/* ---------- page element ---------- */
function pageEl(p, side, w, h) {
  const d = document.createElement("div");
  d.className = "page " + side + (p ? "" : " blank");
  d.style.width = w + "px"; d.style.height = h + "px";
  if (!p) return d; // empty desk beside a cover during its flip
  d.dataset.page = p;
  const msg = document.createElement("div");
  msg.className = "page-msg";
  msg.innerHTML = '<div class="spinner"></div><span>পৃষ্ঠা ' + bn(p) + " লোড হচ্ছে…</span>";
  d.appendChild(msg);
  const img = new Image();
  img.alt = "পৃষ্ঠা " + p;
  img.decoding = "async";
  img.onload = () => { msg.remove(); d.prepend(img); };
  img.onerror = () => {
    msg.innerHTML = "<b>" + bn(p) + "</b><span>এই পৃষ্ঠার ছবি এখনো তৈরি হয়নি।<br>" +
      "<small>" + pageUrl(p) + "</small></span>";
  };
  setImg(img, p);
  const shade = document.createElement("div");
  shade.className = "shade"; d.appendChild(shade);
  return d;
}
function preload(p) {
  if (p < 1 || p > total() || imgCache.has(p)) return;
  const img = new Image(); setImg(img, p); imgCache.set(p, img);
}
function preloadAround() {
  for (let p = current - 4; p <= current + 6; p++) preload(p);
}

/* ---------- render ---------- */
function render() {
  els.book.style.transform = "";
  const { w, h } = pageSize();
  const pages = visiblePages();
  els.book.classList.toggle("single-mode", !isSpread() || pages.length === 1);
  els.spread.innerHTML = "";
  pages.forEach((p, i) => {
    const side = pages.length === 1 ? "single" : i === 0 ? "left" : "right";
    els.spread.appendChild(pageEl(p, side, w, h));
  });
  els.leafLayer.innerHTML = "";
  updateChrome(pages);
  preloadAround();
}
function pageName(p) {
  if (p === 1) return "প্রচ্ছদ";
  if (p === total()) return "শেষ প্রচ্ছদ";
  const pr = printedOf(p);
  return pr >= 1 ? "ছাপা পৃষ্ঠা " + bn(pr) : "সামনের পৃষ্ঠা " + bn(p);
}
function updateChrome(pages = visiblePages()) {
  els.label.textContent =
    pages.map(pageName).join(" – ") + "  ·  " + bn(pages[pages.length - 1]) + "/" + bn(total());
  els.fill.style.width = (pages[pages.length - 1] / total() * 100).toFixed(2) + "%";
  els.prev.disabled = current <= 1;
  els.next.disabled = pages[pages.length - 1] >= total();
  const pr = printedOf(pages[pages.length - 1]);
  if (document.activeElement !== els.input) els.input.value = pr >= 1 ? pr : "";
  history.replaceState(null, "", "#page=" + current);
  // highlight current chapter in TOC
  const curPrinted = printedOf(pages[pages.length - 1]);
  els.tocList.querySelectorAll(".toc-item").forEach((el) => {
    const starts = cfg.chapterStarts;
    const i = Number(el.dataset.idx);
    const active = curPrinted >= starts[i] && (i === starts.length - 1 || curPrinted < starts[i + 1]);
    el.classList.toggle("active", active);
  });
}

/* ---------- flip animation (own CSS-3D implementation) ---------- */
function makeLeaf(w, h, leftPx, frontPage, backPage) {
  const leaf = document.createElement("div");
  leaf.className = "leaf";
  leaf.style.width = w + "px"; leaf.style.height = h + "px"; leaf.style.left = leftPx + "px";
  const mkFace = (cls, p) => {
    const f = document.createElement("div");
    f.className = "face " + cls;
    if (p) {
      const img = new Image(); img.alt = "";
      img.onerror = () => { f.innerHTML = '<div class="page-msg"><b>' + bn(p) + "</b></div>"; };
      setImg(img, p); f.appendChild(img);
    }
    const s = document.createElement("div"); s.className = "shade"; f.appendChild(s);
    return f;
  };
  leaf.append(mkFace("front", frontPage), mkFace("back", backPage));
  els.leafLayer.appendChild(leaf);
  leaf._shades = leaf.querySelectorAll(".shade");
  return leaf;
}
/* Build a flip for dir (+1 next / -1 prev). Returns {set(progress), finish(commit)}
   progress 0..1. Underneath spread is swapped at the halfway point so the
   page being revealed is correct on both sides of the leaf. */
function curlShade(leaf, t) {
  // t 0..1 across the flip: shadow/highlight band sweeps the turning page,
  // strongest mid-flip, like a real page curling over the spine.
  const k = Math.sin(Math.PI * Math.max(0, Math.min(1, t)));
  const band = 15 + 70 * t;
  leaf._shades.forEach((sh, i) => {
    const dirn = i === 0 ? "to left" : "to right";
    sh.style.background =
      "linear-gradient(" + dirn + ", rgba(0,0,0," + (0.34 * k).toFixed(3) + ") 0%, " +
      "rgba(0,0,0," + (0.10 * k).toFixed(3) + ") " + band + "%, " +
      "rgba(255,255,255," + (0.20 * k).toFixed(3) + ") " + Math.min(100, band + 14) + "%, " +
      "rgba(0,0,0," + (0.16 * k).toFixed(3) + ") 100%)";
  });
  return k;
}
function buildFlip(dir) {
  const target = stepTarget(dir);
  if (target === current) return null;
  const { w, h } = pageSize();
  const cur = visiblePages(), tgt = visiblePages(target);
  let leaf, setAngle, swapUnder;
  const renderUnder = (pages) => {
    els.spread.innerHTML = "";
    pages.forEach((p, i) => {
      const side = pages.length === 1 ? "single" : i === 0 ? "left" : "right";
      els.spread.appendChild(pageEl(p, side, w, h));
    });
    els.book.classList.toggle("single-mode", !isSpread() || pages.length === 1);
  };

  if (isSpread() && cur.length === 2 && tgt.length === 2) {
    // classic two-page leaf rotating around the spine
    if (dir > 0) {
      renderUnder([cur[0], tgt[1]]);
      leaf = makeLeaf(w, h, w, cur[1], tgt[0]);
      leaf.style.transformOrigin = "left center";
      setAngle = (t) => { leaf.style.transform = "rotateY(" + (-180 * t) + "deg)"; };
      let swapped = false;
      swapUnder = (t) => { if (t >= 0.5 && !swapped) { swapped = true; renderUnder(tgt); } };
    } else {
      renderUnder([tgt[0], cur[1]]);
      leaf = makeLeaf(w, h, w, tgt[1], cur[0]);
      leaf.style.transformOrigin = "left center";
      setAngle = (t) => { leaf.style.transform = "rotateY(" + (-180 * (1 - t)) + "deg)"; };
      let swapped = false;
      swapUnder = (t) => { if (t >= 0.5 && !swapped) { swapped = true; renderUnder(tgt); } };
    }
  } else if (isSpread()) {
    // Cover <-> first spread, last spread <-> back cover. The leaf always
    // sits on the right half; a blank slot fills the other half and the
    // whole book shifts by half a page so the cover starts/ends centred.
    const fromSingle = cur.length === 1;
    let under, front, back, shiftFrom, shiftTo, underHalf = null;
    if (dir > 0 && fromSingle) {          // open the front cover
      under = [null, tgt[1]]; front = cur[0]; back = tgt[0];
      shiftFrom = -w / 2; shiftTo = 0;
    } else if (dir > 0) {                  // close onto the back cover
      under = [cur[0], null]; underHalf = [null, tgt[0]];
      front = cur[1]; back = null; shiftFrom = 0; shiftTo = -w / 2;
    } else if (fromSingle) {               // reopen from the back cover
      under = [tgt[0], null]; front = tgt[1]; back = cur[0];
      shiftFrom = -w / 2; shiftTo = 0;
    } else {                               // close onto the front cover
      under = [null, cur[1]]; underHalf = [null, null];
      front = tgt[0]; back = cur[0]; shiftFrom = 0; shiftTo = -w / 2;
    }
    renderUnder(under);
    els.book.classList.remove("single-mode");
    leaf = makeLeaf(w, h, w, front, back);
    leaf.style.transformOrigin = "left center";
    setAngle = (t) => {
      leaf.style.transform = "rotateY(" + (dir > 0 ? -180 * t : -180 * (1 - t)) + "deg)";
      els.book.style.transform = "translateX(" + (shiftFrom + (shiftTo - shiftFrom) * t) + "px)";
    };
    let swapped = false;
    swapUnder = (t) => {
      if (underHalf && t >= 0.5 && !swapped) { swapped = true; renderUnder(underHalf); els.book.classList.remove("single-mode"); }
    };
  } else {
    // single page: leaf folds to the spine, then the new page unfolds
    renderUnder(cur);
    leaf = makeLeaf(w, h, 0, dir > 0 ? cur[0] : tgt[0], null);
    let phase2 = false;
    setAngle = (t) => {
      if (t < 0.5) {
        if (phase2) { phase2 = false; leaf.replaceChildren(); leaf.append(...makeLeafFaces(dir > 0 ? cur[0] : tgt[0])); renderUnder(cur); }
        leaf.style.transformOrigin = dir > 0 ? "left center" : "right center";
        leaf.style.transform = "rotateY(" + (dir > 0 ? -88 : 88) * (t * 2) + "deg)";
      } else {
        if (!phase2) { phase2 = true; leaf.replaceChildren(); leaf.append(...makeLeafFaces(dir > 0 ? tgt[0] : cur[0])); renderUnder(tgt); }
        leaf.style.transformOrigin = dir > 0 ? "right center" : "left center";
        leaf.style.transform = "rotateY(" + (dir > 0 ? 88 : -88) * (1 - (t - 0.5) * 2) + "deg)";
      }
    };
    swapUnder = () => {};
  }
  function makeLeafFaces(p) {
    const tmp = document.createElement("div");
    const f = document.createElement("div"); f.className = "face front";
    const img = new Image(); img.alt = "";
    img.onerror = () => { f.innerHTML = '<div class="page-msg"><b>' + bn(p) + "</b></div>"; };
    setImg(img, p); f.appendChild(img);
    const s = document.createElement("div"); s.className = "shade"; f.appendChild(s);
    tmp.appendChild(f);
    return [f];
  }
  setAngle(0);
  return {
    target,
    set(t) {
      t = Math.max(0, Math.min(1, t)); setAngle(t); swapUnder(t);
      if (leaf) { const k = curlShade(leaf, t);
        leaf.style.filter = "drop-shadow(" + (dir > 0 ? -14 : 14) * k + "px 6px 14px rgba(0,0,0," + (0.30 * k).toFixed(3) + "))"; }
    },
    finish(commit) {
      if (commit) current = target;
      animating = false;
      render();
    },
  };
}
function flip(dir) {
  if (animating || !cfg) return;
  const f = buildFlip(dir);
  if (!f) return;
  animating = true;
  const dur = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 680;
  const t0 = performance.now();
  const tick = (now) => {
    const t = dur === 0 ? 1 : Math.min(1, (now - t0) / dur);
    f.set(t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2); // easeInOut
    if (t < 1) requestAnimationFrame(tick); else f.finish(true);
  };
  requestAnimationFrame(tick);
}
function goTo(pdfPage, animateDir) {
  const target = normalize(pdfPage);
  if (target === current) { render(); return; }
  if (animateDir && Math.abs(target - current) <= 2) { flip(animateDir); return; }
  current = target; render();
}

/* ---------- zoom / pan ---------- */
function applyZoom() {
  els.wrap.style.transform =
    "translate(" + panX + "px," + panY + "px) scale(" + zoom + ")";
  els.zoomLabel.textContent = Math.round(zoom * 100) + "%";
}
function setZoom(z, cx, cy) {
  const next = Math.max(1, Math.min(3, z));
  if (next === 1) { panX = panY = 0; }
  else if (cx !== undefined) { // keep the point under the cursor roughly fixed
    const r = els.stage.getBoundingClientRect();
    const px = cx - r.left - r.width / 2, py = cy - r.top - r.height / 2;
    panX = px - (px - panX) * (next / zoom);
    panY = py - (py - panY) * (next / zoom);
  }
  zoom = next; applyZoom();
}

/* ---------- pointer: swipe / drag-flip / click zones / pan ---------- */
let drag = null;
const pointers = new Map(); let pinchDist = 0;
els.stage.addEventListener("pointerdown", (e) => {
  if (e.target.closest(".nav-arrow")) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinchDist = Math.hypot(a.x - b.x, a.y - b.y); drag = null; return;
  }
  drag = { x: e.clientX, y: e.clientY, t: Date.now(), flip: null, dir: 0, moved: false, panX, panY };
  els.stage.setPointerCapture(e.pointerId);
});
els.stage.addEventListener("pointermove", (e) => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2 && pinchDist) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    setZoom(zoom * (d / pinchDist), (a.x + b.x) / 2, (a.y + b.y) / 2);
    pinchDist = d; return;
  }
  if (!drag || (animating && !drag.flip)) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (zoom > 1) {
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    panX = drag.panX + dx; panY = drag.panY + dy; applyZoom();
    return;
  }
  if (!drag.flip && Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy)) {
    drag.dir = dx < 0 ? 1 : -1;
    drag.flip = buildFlip(drag.dir);
    if (drag.flip) animating = true; else drag.moved = true;
  }
  if (drag.flip) {
    drag.moved = true;
    const span = Math.max(220, els.book.clientWidth * 0.55);
    drag.progress = Math.min(1, Math.abs(dx) / span);
    drag.flip.set(drag.progress);
  }
});
function endDrag(e, cancelled) {
  pointers.delete(e.pointerId); if (pointers.size < 2) pinchDist = 0;
  if (!drag) return;
  const d = drag; drag = null;
  if (d.flip) {
    const commit = !cancelled && (d.progress || 0) > 0.32;
    const from = d.progress || 0, to = commit ? 1 : 0, t0 = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - t0) / 260);
      d.flip.set(from + (to - from) * t);
      if (t < 1) requestAnimationFrame(tick); else d.flip.finish(commit);
    };
    requestAnimationFrame(tick);
    return;
  }
  if (cancelled || d.moved || zoom > 1) return;
  // tap / click: left third = prev, right third = next (middle = nothing)
  const r = els.stage.getBoundingClientRect();
  const rel = (e.clientX - r.left) / r.width;
  if (rel < 0.32) flip(-1); else if (rel > 0.68) flip(1);
}
els.stage.addEventListener("pointerup", (e) => endDrag(e, false));
els.stage.addEventListener("pointercancel", (e) => endDrag(e, true));
els.stage.addEventListener("dblclick", (e) => setZoom(zoom > 1 ? 1 : 1.9, e.clientX, e.clientY));
els.stage.addEventListener("wheel", (e) => {
  if (!e.ctrlKey && !e.metaKey) return;
  e.preventDefault();
  setZoom(zoom * (e.deltaY < 0 ? 1.12 : 0.89), e.clientX, e.clientY);
}, { passive: false });

/* ---------- controls ---------- */
els.prev.onclick = () => flip(-1);
els.next.onclick = () => flip(1);
$("btnCover").onclick = () => goTo(1);
$("btnBack").onclick = () => goTo(total());
$("btnZoomIn").onclick = () => setZoom(zoom + 0.25);
$("btnZoomOut").onclick = () => setZoom(zoom - 0.25);
$("btnFull").onclick = toggleFull;
function toggleFull() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.();
}
function jumpFromInput() {
  const v = parseInt(els.input.value, 10);
  if (!Number.isFinite(v)) return;
  goTo(pdfOfPrinted(Math.max(1, v)));
  els.input.blur();
}
$("btnGo").onclick = jumpFromInput;
els.input.addEventListener("keydown", (e) => { if (e.key === "Enter") jumpFromInput(); });

function openToc(open) {
  els.toc.hidden = !open; els.overlay.hidden = !open;
  if (open) updateChrome();
}
$("btnToc").onclick = () => openToc(true);
$("btnTocClose").onclick = () => openToc(false);
els.overlay.onclick = () => { openToc(false); openThumbs(false); };
$("btnShare").onclick = async () => {
  const url = location.href;
  try { if (navigator.share) { await navigator.share({ title: document.title, url }); return; } } catch {}
  try { await navigator.clipboard.writeText(url); $("btnShare").textContent = "✓"; setTimeout(() => $("btnShare").textContent = "↗", 1600); } catch {}
};
let thumbsBuilt = false;
function buildThumbs() {
  if (thumbsBuilt) return; thumbsBuilt = true;
  const grid = $("thumbGrid");
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return; io.unobserve(e.target);
    const img = e.target.querySelector("img");
    pageBlobUrl(Number(e.target.dataset.page)).then((u) => { img.src = u; }).catch(() => {});
  }), { root: grid, rootMargin: "300px" });
  for (let p = 1; p <= total(); p++) {
    const b = document.createElement("button");
    b.className = "thumb"; b.dataset.page = p;
    b.innerHTML = '<img alt=""><span>' + bn(p) + " / " + bn(total()) + "</span>";
    b.onclick = () => { openThumbs(false); goTo(p); };
    grid.appendChild(b); io.observe(b);
  }
}
function openThumbs(open) {
  $("thumbs").hidden = !open;
  if (open) {
    els.overlay.hidden = false; buildThumbs();
    $("thumbGrid").querySelectorAll(".thumb").forEach((el) =>
      el.classList.toggle("active", visiblePages().includes(Number(el.dataset.page))));
    $("thumbGrid").querySelector(".thumb.active")?.scrollIntoView({ block: "center" });
  } else if (els.toc.hidden) els.overlay.hidden = true;
}
$("btnThumbs").onclick = () => openThumbs(true);
$("btnThumbsClose").onclick = () => openThumbs(false);

document.addEventListener("keydown", (e) => {
  if (e.target === els.input) return;
  if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") { e.preventDefault(); flip(1); }
  else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); flip(-1); }
  else if (e.key === "Home") goTo(1);
  else if (e.key === "End") goTo(total());
  else if (e.key === "+" || e.key === "=") setZoom(zoom + 0.25);
  else if (e.key === "-") setZoom(zoom - 0.25);
  else if (e.key === "0") setZoom(1);
  else if (e.key.toLowerCase() === "f") toggleFull();
  else if (e.key.toLowerCase() === "t") openToc(els.toc.hidden);
  else if (e.key.toLowerCase() === "g") openThumbs($("thumbs").hidden);
  else if (e.key === "Escape") { openToc(false); openThumbs(false); }
});
let resizeTimer;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { current = normalize(current); if (!animating) render(); }, 120);
});

/* ---------- boot ---------- */
(async function boot() {
  const cloudId = new URLSearchParams(location.search).get("cloud");
  if (cloudId) {
    try {
      const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
      if (!window.SUPABASE_URL) throw new Error("not configured");
      const sb = createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY);
      const { data: book, error } = await sb.from("books").select("*").eq("id", cloudId).single();
      if (error || !book) throw new Error("book not found or private");
      const paths = Array.from({ length: book.page_count }, (_, i) =>
        book.owner + "/" + book.id + "/page-" + String(i + 1).padStart(3, "0") + ".webp");
      const { data: signed, error: sErr } = await sb.storage.from("book-pages")
        .createSignedUrls(paths, 60 * 60 * 6);
      if (sErr) throw sErr;
      cloudUrls = signed.map((x) => x.signedUrl);
      cfg = { title: book.title, subtitle: book.author || "", authors: book.author || "",
        totalPages: book.page_count, printedPageOffset: 0, pagePad: 3,
        pagePattern: "", chapters: [], chapterStarts: [] };
    } catch {
      els.label.textContent = "বইটা পাওয়া যায়নি — private হলে owner-কে login করতে হবে।";
      return;
    }
  } else try {
    const slug = new URLSearchParams(location.search).get("book") || "computing-career";
    cfg = await (await fetch("books/" + slug + "/config.json", { cache: "no-cache" })).json();
    cfg._base = "books/" + slug + "/";
    cfg.pagePattern = cfg._base + cfg.pagePattern;
    try { bundleManifest = await (await fetch(cfg._base + "bundles/manifest.json")).json(); } catch { bundleManifest = null; }
  } catch {
    els.label.textContent = "config.json লোড করা যায়নি — লোকাল সার্ভার দিয়ে খুলুন (python3 -m http.server)";
    return;
  }
  $("bookTitle").textContent = cfg.title || "COMPUTING CAREER";
  $("bookSub").textContent = cfg.subtitle || "";
  $("tocAuthors").textContent = cfg.authors || "";
  document.title = (cfg.title || "Flipbook") + " — Flipbook";
  els.input.max = Math.max(1, printedOf(total() - 1));

  const chapters = cfg.chapters && cfg.chapters.length
    ? cfg.chapters
    : cfg.chapterStarts.map((printed, i) => ({ n: i + 1, printed, title_bn: "অধ্যায় " + bn(i + 1), title_en: "" }));
  cfg.chapterStarts = chapters.map((c) => c.printed);
  els.tocList.innerHTML = "";
  chapters.forEach((c, i) => {
    const b = document.createElement("button");
    b.className = "toc-item"; b.dataset.idx = i;
    b.innerHTML =
      '<span class="toc-num">' + bn(c.n) + '</span>' +
      '<span class="toc-txt"><b></b><small></small></span>' +
      '<span class="toc-pg">পৃষ্ঠা ' + bn(c.printed) + "</span>";
    b.querySelector("b").textContent = c.title_bn;
    b.querySelector("small").textContent = c.title_en || "";
    b.onclick = () => { openToc(false); goTo(pdfOfPrinted(c.printed)); };
    els.tocList.appendChild(b);
  });

  const m = location.hash.match(/page=(\d+)/);
  current = normalize(m ? Number(m[1]) : 1);
  applyZoom();
  render();
})();
