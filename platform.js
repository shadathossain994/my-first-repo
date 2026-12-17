/* Flipbook Platform dashboard — Supabase Auth + Postgres (RLS) + Storage.
   PDF pages are rendered in the browser with PDF.js, so there is no
   server processing cost. Page images go to the private 'book-pages'
   bucket at {owner}/{book_id}/page-001.webp … */
const $ = (id) => document.getElementById(id);
const configured = window.SUPABASE_URL && window.SUPABASE_ANON_KEY;
if (!configured) { $("setupCard").hidden = false; throw new Error("Supabase not configured"); }
const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
const pdfjs = await import("https://cdn.jsdelivr.net/npm/pdfjs-dist@4.2.67/build/pdf.min.mjs");
pdfjs.GlobalWorkerOptions.workerSrc =
  "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.2.67/build/pdf.worker.min.mjs";
const sb = createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY);
let user = null;

const shareUrl = (id) => location.origin + location.pathname.replace(/platform\.html$/, "") +
  "book.html?cloud=" + id;
const pagePath = (bookId, p) =>
  user.id + "/" + bookId + "/page-" + String(p).padStart(3, "0") + ".webp";

async function refresh() {
  const { data } = await sb.auth.getSession();
  user = data.session?.user || null;
  $("authCard").hidden = !!user;
  $("dash").hidden = !user;
  $("who").textContent = user ? user.email : "";
  if (user) loadMyBooks();
}
sb.auth.onAuthStateChange(refresh);
refresh();

$("btnLogin").onclick = async () => {
  const { error } = await sb.auth.signInWithPassword(
    { email: $("email").value.trim(), password: $("password").value });
  $("authMsg").textContent = error ? error.message : "Login হয়েছে।";
};
$("btnSignup").onclick = async () => {
  const { error } = await sb.auth.signUp(
    { email: $("email").value.trim(), password: $("password").value });
  $("authMsg").textContent = error ? error.message
    : "Account তৈরি হয়েছে। Email-এ confirmation link গেলে click করে login করুন।";
};
$("btnGoogle").onclick = () => sb.auth.signInWithOAuth(
  { provider: "google", options: { redirectTo: location.href } });
$("btnLogout").onclick = () => sb.auth.signOut();

async function loadMyBooks() {
  const { data, error } = await sb.from("books").select("*")
    .eq("owner", user.id).order("created_at", { ascending: false });
  const box = $("myBooks");
  if (error) { box.innerHTML = "<p class='muted'>" + error.message + "</p>"; return; }
  if (!data.length) { box.innerHTML = "<p class='muted'>এখনো কোনো বই নেই। উপরে প্রথম বই upload করুন।</p>"; return; }
  box.innerHTML = "";
  for (const b of data) {
    const el = document.createElement("div"); el.className = "book";
    el.innerHTML = `<img alt=""><div class="meta"><h3></h3>
      <div class="muted"></div>
      <span class="badge ${b.visibility === "public" ? "pub" : ""}">
      ${b.visibility === "public" ? "🌐 Public" : "🔒 Private"}</span></div>
      <div class="acts">
        <a target="_blank" rel="noopener">পড়ুন</a>
        <button data-a="toggle">${b.visibility === "public" ? "Private করুন" : "Public করুন"}</button>
        <button data-a="share">Link copy</button>
        <button data-a="del">Delete</button>
      </div>`;
    el.querySelector("h3").textContent = b.title;
    el.querySelector(".muted").textContent =
      (b.author || "") + " · " + b.page_count + " পৃষ্ঠা";
    el.querySelector("a").href = shareUrl(b.id);
    if (b.cover_path) {
      const { data: s } = await sb.storage.from("book-pages")
        .createSignedUrl(b.cover_path, 3600);
      if (s) el.querySelector("img").src = s.signedUrl;
    }
    el.querySelector('[data-a="toggle"]').onclick = async () => {
      await sb.from("books").update(
        { visibility: b.visibility === "public" ? "private" : "public" }).eq("id", b.id);
      loadMyBooks();
    };
    el.querySelector('[data-a="share"]').onclick = async (e) => {
      await navigator.clipboard.writeText(shareUrl(b.id));
      e.target.textContent = "✓ Copy হয়েছে";
      setTimeout(() => e.target.textContent = "Link copy", 1600);
    };
    el.querySelector('[data-a="del"]').onclick = async () => {
      if (!confirm("“" + b.title + "” delete করবেন?")) return;
      const paths = Array.from({ length: b.page_count }, (_, i) => pagePath(b.id, i + 1));
      await sb.storage.from("book-pages").remove(paths);
      await sb.from("books").delete().eq("id", b.id);
      loadMyBooks();
    };
    box.appendChild(el);
  }
}

$("btnUpload").onclick = async () => {
  const file = $("upFile").files[0];
  const title = $("upTitle").value.trim();
  if (!file || !title) { $("msg").textContent = "বইয়ের নাম আর PDF file দুটোই দিন।"; return; }
  $("btnUpload").disabled = true;
  const prog = $("upProg"); prog.hidden = false; prog.value = 0;
  try {
    const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    const total = pdf.numPages;
    const { data: book, error } = await sb.from("books").insert({
      owner: user.id, title, author: $("upAuthor").value.trim(),
      page_count: total, visibility: $("upPublic").checked ? "public" : "private",
    }).select().single();
    if (error) throw error;
    for (let p = 1; p <= total; p++) {
      const page = await pdf.getPage(p);
      const base = page.getViewport({ scale: 1 });
      const scale = 1000 / base.width;
      const vp = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
      await page.render({ canvasContext: canvas.getContext("2d"), viewport: vp }).promise;
      const blob = await new Promise((r) => canvas.toBlob(r, "image/webp", 0.82));
      const { error: upErr } = await sb.storage.from("book-pages")
        .upload(pagePath(book.id, p), blob, { contentType: "image/webp", upsert: true });
      if (upErr) throw upErr;
      prog.value = Math.round(p / total * 100);
      $("msg").textContent = "পৃষ্ঠা " + p + " / " + total + " upload হচ্ছে…";
    }
    await sb.from("books").update({ cover_path: pagePath(book.id, 1) }).eq("id", book.id);
    $("msg").textContent = "হয়ে গেছে! Share link: " + shareUrl(book.id);
    loadMyBooks();
  } catch (e) {
    $("msg").textContent = "সমস্যা: " + (e.message || e);
  } finally { $("btnUpload").disabled = false; }
};
