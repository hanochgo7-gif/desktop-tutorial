/* MIFTAH Projects — site behaviour. No dependencies.
   Menu, hero video control, the section drawing reveal, the project-review form, and analytics hooks. */
(function () {
  "use strict";
  var doc = document.documentElement, LANG = doc.lang === "he" ? "he" : "en";
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---- analytics: sends only if a provider is present on the page (none is configured by default) ----
  function track(name, props) {
    props = props || {};
    props.lang = LANG;
    try {
      if (typeof window.plausible === "function") window.plausible(name, { props: props });
      if (Array.isArray(window.dataLayer)) window.dataLayer.push(Object.assign({ event: name }, props));
    } catch (e) {}
  }
  window.miftahTrack = track;

  // ---- where this visit came from: kept for this tab only, sent with an enquiry so leads can be traced to their source ----
  var SRC = {};
  try {
    SRC = JSON.parse(sessionStorage.getItem("miftah-src") || "null");
    if (!SRC) {
      var q = new URLSearchParams(location.search), ref = "";
      try { ref = document.referrer ? new URL(document.referrer).hostname : ""; } catch (x) {}
      if (ref === location.hostname) ref = "";
      SRC = { landing: location.pathname, referrer: ref };
      ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "gclid", "gbraid", "wbraid", "msclkid", "li_fat_id"].forEach(function (k) { if (q.get(k)) SRC[k] = q.get(k).slice(0, 100); });
      sessionStorage.setItem("miftah-src", JSON.stringify(SRC));
    }
  } catch (x) { SRC = SRC || {}; }
  document.addEventListener("click", function (e) {
    var a = e.target.closest("a, button"); if (!a) return;
    var href = a.getAttribute("href") || "";
    if (a.dataset.track) track(a.dataset.track, { label: a.dataset.label || a.textContent.trim().slice(0, 60) });
    else if (href.indexOf("tel:") === 0) track("phone_click", { where: a.dataset.where || "" });
    else if (href.indexOf("mailto:") === 0) track("email_click", {});
  });

  // ---- the language link keeps the query (?crop=…&need=…) and the #section ----
  Array.prototype.forEach.call(document.querySelectorAll("a.lang"), function (a) {
    if ((location.search || location.hash) && a.getAttribute("href").indexOf("?") < 0 && a.getAttribute("href").indexOf("#") < 0) a.setAttribute("href", a.getAttribute("href") + location.search + location.hash);
  });

  // ---- mobile menu ----
  var mb = document.getElementById("menu-btn"), nav = document.getElementById("nav");
  if (mb && nav) {
    var mbt = mb.querySelector(".mb-t");
    function setMenu(open) {
      nav.classList.toggle("open", open); mb.setAttribute("aria-expanded", open ? "true" : "false");
      var lbl = open ? mb.dataset.close : mb.dataset.open;
      if (lbl) { mb.setAttribute("aria-label", lbl); if (mbt) mbt.textContent = lbl; }
      document.body.classList.toggle("menu-open", open);
      if (window.miftahHead) window.miftahHead();
    }
    document.addEventListener("click", function (e) { if (mb.getAttribute("aria-expanded") === "true" && !nav.contains(e.target) && !mb.contains(e.target)) setMenu(false); });
    mb.addEventListener("click", function () { setMenu(mb.getAttribute("aria-expanded") !== "true"); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && mb.getAttribute("aria-expanded") === "true") { setMenu(false); mb.focus(); } });
    nav.addEventListener("click", function (e) { if (e.target.closest("a")) setMenu(false); });
    var mmx = document.getElementById("mm-x"); if (mmx) mmx.addEventListener("click", function () { setMenu(false); mb.focus(); });
    // the menu card's clock and greeting, by the time in Israel
    var mt = nav.querySelector(".mm-time"), mh = nav.querySelector(".mm-hi"), G = []; try { G = JSON.parse(mh.getAttribute("data-greet")); } catch (e) {}
    function tick() {
      if (!mt || !window.Intl) return;
      var p = {}; new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
      mt.textContent = p.hour + ":" + p.minute; var h = parseInt(p.hour, 10);
      if (G.length === 4) mh.textContent = h >= 5 && h < 12 ? G[0] : h >= 12 && h < 17 ? G[1] : h >= 17 && h < 21 ? G[2] : G[3];
    }
    tick(); setInterval(tick, 20000);
  }

  // ---- header steps aside while scrolling down, returns on the way up; phone action bar after the opening ----
  (function () {
    var head = document.querySelector(".site-head"), bar = document.getElementById("mbar"), lastY = window.scrollY, ticking = false;
    var ends = document.querySelectorAll(".cta-band, .site-foot"), endVisible = false;
    if (bar) { bar.hidden = false; document.body.classList.add("has-mbar"); }
    if (bar && "IntersectionObserver" in window) {  // the bar steps aside where the page already offers both actions
      var seen = [];
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) { var i = seen.indexOf(e.target); if (e.isIntersecting && i < 0) seen.push(e.target); else if (!e.isIntersecting && i >= 0) seen.splice(i, 1); });
        endVisible = seen.length > 0; update();
      });
      Array.prototype.forEach.call(ends, function (el) { io.observe(el); });
    }
    function update() {
      ticking = false;
      var y = window.scrollY, down = y > lastY + 4, up = y < lastY - 4, menuOpen = mb && mb.getAttribute("aria-expanded") === "true";
      if (head && !menuOpen && !head.contains(document.activeElement)) { if (down && y > 160) head.classList.add("away"); else if (up || y < 160) head.classList.remove("away"); }
      if (bar) { var on = y > window.innerHeight * .6 && !endVisible; bar.classList.toggle("on", on); bar.inert = !on; if (!on) bar.setAttribute("aria-hidden", "true"); else bar.removeAttribute("aria-hidden"); }
      // see-through over the opening photo; white once the page moves, or while the menu is open
      if (head) head.classList.toggle("solid", !document.body.classList.contains("top-dark") || y > 40 || !!menuOpen);
      if (down || up) lastY = y;
    }
    window.addEventListener("scroll", function () { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
    document.addEventListener("focusin", function (e) { if (head && head.contains(e.target)) head.classList.remove("away"); });
    window.miftahHead = update;
    if (bar) { bar.inert = true; bar.setAttribute("aria-hidden", "true"); }
    requestAnimationFrame(update);  // after the first paint, so reading scrollY doesn't force a layout during load (Team G 8)
  })();

  // ---- the moving line of what we build: a pause button (WCAG 2.2.2) ----
  Array.prototype.forEach.call(document.querySelectorAll(".ticker"), function (tk) {
    var b = tk.querySelector(".ticker-btn"); if (!b) return;
    b.addEventListener("click", function () {
      var paused = tk.classList.toggle("paused");
      b.setAttribute("aria-pressed", paused ? "true" : "false");
    });
  });

  // ---- videos: choose a source for the screen, honour reduced motion, always offer pause ----
  document.querySelectorAll("video[data-src-wide]").forEach(function (v) {
    var btn = document.querySelector('[data-video="' + v.id + '"]');
    var portrait = window.matchMedia("(max-width: 720px) and (orientation: portrait)").matches;
    var small = window.matchMedia("(max-width: 1100px)").matches;
    var src = portrait && v.dataset.srcPortrait ? v.dataset.srcPortrait : (small && v.dataset.srcSmall ? v.dataset.srcSmall : v.dataset.srcWide);
    // H.264 MP4 everywhere it plays; WebM (VP9) for browsers built without H.264
    if (!v.canPlayType('video/mp4; codecs="avc1.640028"') && v.canPlayType('video/webm; codecs="vp9"')) src = src.replace(/\.mp4$/, ".webm");
    var ICON = { pause: "M2 1h3v10H2zM7 1h3v10H7z", play: "M2 1l9 5-9 5z" };
    function label(playing) { if (!btn) return; btn.querySelector("span").textContent = playing ? btn.dataset.pause : btn.dataset.play; btn.querySelector("path").setAttribute("d", playing ? ICON.pause : ICON.play); }
    function start() {
      if (!v.getAttribute("src")) { v.setAttribute("src", src); }
      var p = v.play(); if (p && p.catch) p.catch(function () { label(false); });
      label(true);
    }
    // load after the page has loaded, so the poster (LCP) and text come first; never with reduced motion
    var cn = navigator.connection, slow = cn && (cn.saveData || /(^|-)(2g|3g)$/.test(cn.effectiveType || ""));
    var touched = false;  // phones play too (the 1.7 MB portrait cut), after the page has loaded; not with reduced motion, data saver or 2G/3G
    function go() { if (touched) return; if (reduce || slow) { label(false); return; } start(); }
    if (document.readyState === "complete") setTimeout(go, 300);
    else window.addEventListener("load", function () { setTimeout(go, 300); });
    if (btn) btn.addEventListener("click", function () {
      touched = true;
      if (v.paused || !v.getAttribute("src")) { start(); track("video_play", { id: v.id }); }
      else { v.pause(); label(false); track("video_pause", { id: v.id }); }
    });
    v.addEventListener("error", function () { if (btn) btn.hidden = true; });
  });

  // ---- the section drawing builds itself once, the first time it is seen ----
  document.querySelectorAll(".drawing[data-animate]").forEach(function (fig) {
    if (reduce || !("IntersectionObserver" in window)) return;
    function arm() {  // measured when the browser is idle, so it doesn't add a forced layout to page load
      var r = fig.getBoundingClientRect();
      if (r.top < innerHeight && r.bottom > 0) return;  // already on screen: leave it drawn
      fig.querySelectorAll(".dw-anim").forEach(function (p) {
        if (!p.getClientRects().length) return;  // the hidden (desktop or phone) version
        var len = 0; try { len = Math.ceil(p.getTotalLength()); } catch (e) { len = 600; }
        p.style.setProperty("--len", len);
      });
      fig.classList.add("armed");
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (en) { if (en.isIntersecting) { fig.classList.add("play"); io.disconnect(); } });
      }, { threshold: .35 });
      io.observe(fig);
    }
    (window.requestIdleCallback || function (f) { setTimeout(f, 200); })(arm);
  });

  // ---- the projects globe loads on request (or once the visitor scrolls near it), so the page itself stays light ----
  var gf = document.getElementById("globe-frame");
  if (gf) {
    var gi = gf.querySelector("iframe"), gb = gf.querySelector(".globe-go"), go = function (trigger) {
      if (gi.getAttribute("src")) return;
      gf.setAttribute("aria-busy", "true"); gf.classList.add("loading"); gi.hidden = false; if (gb.dataset.loading) gb.textContent = gb.dataset.loading;
      gi.addEventListener("load", function () { gf.classList.remove("loading"); gf.classList.add("on"); gf.removeAttribute("aria-busy"); if (trigger === "click" || document.activeElement === gb) gi.focus(); }, { once: true });
      gi.src = gi.dataset.src; track("globe_load", { trigger: trigger });
    };
    gb.addEventListener("click", function () { go("click"); });
    if (!window.matchMedia("(max-width: 760px)").matches) {  // on a phone the globe costs ~450 KB: only on a tap
      var near = function () { var r = gf.getBoundingClientRect(); if (r.top < innerHeight * 1.2 && r.bottom > 0) { go("scroll"); window.removeEventListener("scroll", near); } };
      window.addEventListener("scroll", near, { passive: true });
    }
  }

  // ---- crop selector: tabs switch the specs, the project and the drawing (arrow keys move between tabs) ----
  document.querySelectorAll(".crop").forEach(function (sec) {
    var tabs = Array.prototype.slice.call(sec.querySelectorAll('[role="tab"]')), fig = sec.querySelector(".crop-dw"), tmr = 0;
    function shown() { var s = sec.querySelector('[role="tab"][aria-selected="true"]'); return s ? s.dataset.crop : ""; }
    var last = shown();
    function pick(tab, focus, quiet) {
      tabs.forEach(function (t) {
        var on = t === tab, panel = document.getElementById(t.getAttribute("aria-controls"));
        t.setAttribute("aria-selected", on ? "true" : "false"); t.tabIndex = on ? 0 : -1; if (panel) panel.hidden = !on;
      });
      if (fig) fig.setAttribute("data-crop", tab.dataset.crop);
      if (focus) tab.focus();
      if (!quiet) { clearTimeout(tmr); tmr = setTimeout(function () { var c = shown(); if (c && c !== last) { last = c; track("crop_select", { crop: c }); } }, 800); }
    }
    var want = ""; try { want = new URLSearchParams(location.search).get("crop") || ""; } catch (x) {}
    var hm = /^#crop-([a-z]+)$/.exec(location.hash || ""); if (hm) want = hm[1];
    tabs.forEach(function (t) { if (want && t.dataset.crop === want) { pick(t, false, true); last = want; } });
    tabs.forEach(function (t, i) {
      t.addEventListener("click", function () { pick(t, false); });
      t.addEventListener("keydown", function (e) {
        var rtl = document.dir === "rtl", k = e.key, n = tabs.length, j = -1;
        if (k === "ArrowRight") j = rtl ? i - 1 : i + 1; else if (k === "ArrowLeft") j = rtl ? i + 1 : i - 1; else if (k === "Home") j = 0; else if (k === "End") j = n - 1;
        if (j < 0 && k !== "ArrowRight" && k !== "ArrowLeft" && k !== "Home") return;
        e.preventDefault(); pick(tabs[(j + n) % n], true);
      });
    });
  });

  // ---- swipeable rows (the build steps on phones) can be scrolled from the keyboard too ----
  document.querySelectorAll(".build .steps").forEach(function (row) {
    function mark() {
      var scrolls = row.scrollWidth > row.clientWidth + 2;
      if (scrolls) row.tabIndex = 0; else row.removeAttribute("tabindex");
    }
    mark(); window.addEventListener("resize", mark);
  });

  // ---- 404 under /he/: the Hebrew block first ----
  var nfh = document.querySelector(".nf-he"), nfw = nfh && nfh.parentNode;
  if (nfh && /^\/he(\/|$)/.test(location.pathname)) { nfw.insertBefore(nfh, nfw.firstChild); nfh.classList.add("first"); }

  // ---- print button on the profile page ----
  var pb = document.getElementById("print-btn");
  if (pb) pb.addEventListener("click", function () { track("profile_print", {}); window.print(); });

  // ---- project-review form ----
  var form = document.getElementById("review-form");
  if (!form) return;
  var M = {};  // every message comes from content.py through the page (data-msg)
  try { M = JSON.parse(form.dataset.msg || "{}"); } catch (x) { M = {}; }
  M.send = form.querySelector("[type=submit]").textContent;
  var started = false, t0 = Date.now(), busy = false;
  form.addEventListener("input", function () { if (!started) { started = true; track("form_start", {}); } }, { once: false });
  // keep what was typed if the visitor leaves and comes back in this tab (this browser only; cleared after sending)
  var DK = "miftah-form-3";  // new key when the questions change, so an old draft cannot fill a field with a stale code  // one draft for both languages: values are codes, so a switch keeps them
  function saveDraft() { try { var d = {}; Array.prototype.forEach.call(form.elements, function (el) { if (!el.name || el.name === "mt_hp" || el.type === "submit") return; if (el.type === "checkbox" && el.name !== "consent") { if (el.checked) (d[el.name] = d[el.name] || []).push(el.value); } else if (el.type === "radio" || el.type === "checkbox") { if (el.checked) d[el.name] = el.value; } else if (el.value) d[el.name] = el.value; }); sessionStorage.setItem(DK, JSON.stringify(d)); } catch (x) {} }
  try { var dr = JSON.parse(sessionStorage.getItem(DK) || "null"); if (dr) Array.prototype.forEach.call(form.elements, function (el) { if (!(el.name in dr)) return; var v = dr[el.name]; if (el.type === "radio" || el.type === "checkbox") el.checked = Array.isArray(v) ? v.indexOf(el.value) >= 0 : el.value === v; else if (!Array.isArray(v)) el.value = v; }); } catch (x) {}
  // arriving from a crop or a page: the link says what the visitor came for, and that wins over an older draft
  try {
    var qp = new URLSearchParams(location.search), qc = qp.get("crop"), qn = qp.get("need"), cm = JSON.parse(form.dataset.crops || "{}");
    if (qc && cm[qc] && form.crop) form.crop.value = cm[qc];
    if (qn) { var pv = { nethouse: "nethouse", turnkey: "farm" }[qn.replace(/[^a-z]/g, "")], nr = pv && form.querySelector('[data-group="project"][value="' + pv + '"]'); if (nr) nr.checked = true; }
  } catch (x) {}
  form.addEventListener("input", saveDraft); form.addEventListener("change", saveDraft);

  var sizeNote = document.getElementById("size-note");
  function countryVal() { return form.elements.country ? form.elements.country.value : ""; }
  function ticked(name) { return Array.prototype.map.call(form.querySelectorAll('[data-group="' + name + '"]:checked'), function (x) { return x.value; }); }
  function sizeCheck() {
    if (!sizeNote) return;
    var msg = ticked("project").indexOf("farm") >= 0 && countryVal() === "IL" ? M.tk_il : "";
    sizeNote.textContent = msg; sizeNote.hidden = !msg;
  }
  // the planting date only matters for new land
  var plantBox = document.getElementById("fs-planting");
  function landMode() { if (!plantBox) return; var nw = (form.querySelector('[name="land"]:checked') || {}).value === "new"; plantBox.hidden = !nw; }
  form.addEventListener("change", function (e) { if (e.target.dataset.group === "project" || e.target.name === "country") sizeCheck(); if (e.target.name === "land") landMode(); });
  sizeCheck(); landMode();

  function fieldOf(el) { return el.closest(".field, fieldset, .check"); }
  // focus the first problem and bring its question (with its message) into view
  function showBad(el) { try { el.focus({ preventScroll: true }); } catch (x) { el.focus(); } var box = fieldOf(el) || el; box.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }
  function setErr(el, msg) {
    var box = fieldOf(el), id = (el.name || el.id) + "-err", e = document.getElementById(id);
    if (msg) {
      if (!e) { e = document.createElement("p"); e.className = "err"; e.id = id; var lg = box.tagName === "FIELDSET" && box.querySelector("legend"); if (lg) box.insertBefore(e, lg.nextSibling); else box.appendChild(e); } // a group's message sits under its question, where it is seen
      e.textContent = msg;
      var targets = el.type === "radio" ? form.querySelectorAll('[name="' + el.name + '"]') : [el];
      Array.prototype.forEach.call(targets, function (t) { t.setAttribute("aria-invalid", "true"); var d = (t.getAttribute("aria-describedby") || "").split(" ").filter(Boolean); if (d.indexOf(id) < 0) d.push(id); t.setAttribute("aria-describedby", d.join(" ")); });
    } else if (e) {
      e.remove();
      var ts = el.type === "radio" ? form.querySelectorAll('[name="' + el.name + '"]') : [el];
      Array.prototype.forEach.call(ts, function (t) { t.removeAttribute("aria-invalid"); var d = (t.getAttribute("aria-describedby") || "").split(" ").filter(function (x) { return x && x !== id; }); if (d.length) t.setAttribute("aria-describedby", d.join(" ")); else t.removeAttribute("aria-describedby"); });
    }
  }
  function validate() {
    var bad = [];
    var nm = form.elements.name, nOk = !!nm.value.trim(); setErr(nm, nOk ? "" : M.req); if (!nOk) bad.push(nm);
    var c1 = form.elements.country, cv = countryVal();
    setErr(c1, cv ? "" : M.choose); if (!cv) bad.push(c1);
    var em = form.elements.email, ph = form.elements.phone, ev = em.value.trim(), pv = ph.value.trim();
    var emOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(ev), phOk = /^[+()\d\s.\-]+$/.test(pv) && pv.replace(/\D/g, "").length >= 7;
    setErr(ph, !pv ? M.req : phOk ? "" : M.phone); if (!phOk) bad.push(ph);
    setErr(em, !ev ? M.req : emOk ? "" : M.email); if (!emOk) bad.push(em);
    var first = form.querySelector('[data-group="project"]');
    setErr(first, ticked("project").length ? "" : M.choose); if (!ticked("project").length) bad.push(first);
    setErr(form.consent, form.consent.checked ? "" : M.consent); if (!form.consent.checked) bad.push(form.consent);
    return bad;
  }
  // a quiet check mark on a field once it is filled in correctly, and the message as soon as one is left wrong (not only at the end)
  function good(el) {
    var v = (el.value || "").trim();
    if (el.name === "email") return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
    if (el.name === "phone") return /^[+()\d\s.\-]+$/.test(v) && v.replace(/\D/g, "").length >= 7;
    return !!v;
  }
  ["name", "company", "role", "phone", "email"].forEach(function (n) {
    var el = form.elements[n]; if (!el) return;
    el.addEventListener("blur", function () {
      var v = el.value.trim(), box = fieldOf(el);
      box.classList.toggle("ok", !!v && good(el));
      if (v && !good(el) && n !== "company" && n !== "role") setErr(el, M[n] || M.req);
      if (n === "email") typo(el);
    });
    el.addEventListener("input", function () { var box = fieldOf(el); if (box.classList.contains("ok") && !good(el)) box.classList.remove("ok"); });
  });
  // a likely typo in the email's domain: offer the fix in one tap
  var FIX = { "gmial.com": "gmail.com", "gmal.com": "gmail.com", "gamil.com": "gmail.com", "gmail.co": "gmail.com", "gmail.con": "gmail.com", "gmail.cm": "gmail.com", "gnail.com": "gmail.com",
    "hotmial.com": "hotmail.com", "hotmail.co": "hotmail.com", "hotmal.com": "hotmail.com", "yahooo.com": "yahoo.com", "yaho.com": "yahoo.com", "outlok.com": "outlook.com",
    "walla.co.l": "walla.co.il", "walla.com": "walla.co.il", "wala.co.il": "walla.co.il", "netvision.net": "netvision.net.il", "bezeqint.com": "bezeqint.net" };
  function typo(el) {
    var old = document.getElementById("email-fix"); if (old) old.remove();
    var v = el.value.trim(), at = v.lastIndexOf("@"); if (at < 1) return;
    var fix = FIX[v.slice(at + 1).toLowerCase()]; if (!fix) return;
    var sug = v.slice(0, at + 1) + fix, b = document.createElement("button");
    b.type = "button"; b.id = "email-fix"; b.className = "lnk did-you"; b.textContent = (M.did_you || "{email}").replace("{email}", sug);
    b.addEventListener("click", function () { el.value = sug; b.remove(); var box = fieldOf(el); box.classList.add("ok"); setErr(el, ""); saveDraft(); el.focus(); });
    fieldOf(el).appendChild(b);
  }

  // re-check a flagged field as it is typed in, so its message is gone before the next tap (a message vanishing on blur moves the Send button away from the finger)
  function recheck(e) { if (e.target.getAttribute("aria-invalid") === "true") { var bad = validate(); if (st1 && !st1.hidden) bad.forEach(function (el) { if (!st1.contains(el)) setErr(el, ""); }); } }
  form.addEventListener("input", recheck); form.addEventListener("change", recheck);

  // two steps: the project first, then how to reach you (without JS both steps show, with one Send)
  var st1 = document.getElementById("fstep-1"), st2 = document.getElementById("fstep-2"), prog = form.querySelectorAll(".fprog li");
  function goStep(n, focus) {
    if (!st1 || !st2) return;
    st1.hidden = n !== 1; st2.hidden = n !== 2;
    Array.prototype.forEach.call(prog, function (li, i) { li.classList.toggle("on", i === n - 1); li.classList.toggle("done", i < n - 1); });
    if (n === 2) { var you = document.getElementById("f-you"), yt = document.getElementById("f-you-t"); if (you && yt) { yt.textContent = [form.elements.name.value.trim(), form.elements.phone.value.trim(), form.elements.email.value.trim()].filter(Boolean).join(" · "); you.hidden = !yt.textContent; } }
    if (focus) { var h = (n === 1 ? st1 : st2).querySelector(".fstep-h"); if (h) h.focus(); }
  }
  if (st1 && st2) {
    form.classList.add("stepped"); goStep(1, false);
    form.querySelector("[data-next]").addEventListener("click", function () {
      var bad = validate(), mine = [];
      bad.forEach(function (el) { if (st1.contains(el)) mine.push(el); else setErr(el, ""); });
      mine.sort(function (a, b) { return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1; });
      if (mine.length) { showBad(mine[0]); track("form_invalid", { fields: mine.length, step: 1 }); return; }
      goStep(2, true); track("form_step", { step: 2 });
      try { history.pushState({ miftahStep: 2 }, ""); } catch (x) {}
    });
    Array.prototype.forEach.call(form.querySelectorAll("[data-back]"), function (bk) { bk.addEventListener("click", function () { if (history.state && history.state.miftahStep === 2) history.back(); else goStep(1, true); }); });
    window.addEventListener("popstate", function () { if (!st2.hidden) goStep(1, true); });
  }

  function label(name) {
    var grp = form.querySelectorAll('[data-group="' + name + '"]');
    if (grp.length) return Array.prototype.filter.call(grp, function (c) { return c.checked; }).map(function (c) { return c.closest("label").textContent.trim(); }).join(", ");
    var el = form.elements[name]; if (!el) return "";
    if (el.tagName === "SELECT") return el.value ? el.options[el.selectedIndex].text : "";
    if (el.length && el[0] && (el[0].type === "radio" || el[0].type === "checkbox")) return Array.prototype.map.call(form.querySelectorAll('[name="' + name + '"]:checked'), function (c) { return c.closest("label").textContent.trim(); }).join(", ");
    if (el.type === "checkbox") return el.checked ? "✓" : "";
    return (el.value || "").trim();
  }
  function val(name) { var c = form.querySelector('[name="' + name + '"]:checked'); return c ? c.value : ""; }
  function payload() {
    var land = (form.querySelector('[name="land"]:checked') || {}).value || "";
    return {
      name: label("name"), company: label("company"), role: label("role"), phone: label("phone"), email: label("email"), country: label("country"), country_code: countryVal(),
      project: label("project"), project_codes: ticked("project"), size: label("size"), stage: label("stage"), stage_code: form.stage.value,
      land: label("land"), land_code: land, planting: land === "new" ? label("planting") : "", crop: label("crop"), message: label("message"),
      lang: LANG, page: location.pathname, sent_at: new Date().toISOString(), source: SRC, lead_id: leadId
    };
  }
  function brief(p) {
    var lines = [M.brief];
    (M.keys || []).forEach(function (k) { if (p[k[1]]) lines.push(k[0] + ": " + p[k[1]]); });
    return lines.join("\n");
  }
  var leadId = (Date.now().toString(36) + Math.random().toString(36).slice(2, 8)).toUpperCase();
  var status = document.getElementById("form-status");
  // a phone button and the copyable summary, on every result (success, error, not connected) (Teams B+C 11, D 26)
  function resultBox(p, where) {
    var box = document.createElement("div"), pre = document.createElement("pre"), cb = document.createElement("button");
    pre.className = "brief";
    brief(p).split("\n").forEach(function (line, i) {
      if (i) pre.appendChild(document.createTextNode("\n"));
      var c = line.indexOf(": ");
      if (c < 0) { pre.appendChild(document.createTextNode(line)); return; }
      pre.appendChild(document.createTextNode(line.slice(0, c + 2)));
      var v = document.createElement("bdi"); v.textContent = line.slice(c + 2); pre.appendChild(v);
    });
    cb.type = "button"; cb.className = "btn btn-line"; cb.textContent = M.copy;
    cb.addEventListener("click", function () {
      var done = function () { cb.textContent = M.copied; };
      try { navigator.clipboard.writeText(pre.textContent).then(done, function () { selectPre(); }); } catch (x) { selectPre(); }
      function selectPre() { var r = document.createRange(); r.selectNodeContents(pre); var s = getSelection(); s.removeAllRanges(); s.addRange(r); }
    });
    var tel = document.createElement("a"); tel.className = "btn btn-primary"; tel.href = "tel:" + form.dataset.tel; tel.textContent = M.call; tel.setAttribute("data-where", where);
    var row = document.createElement("div"); row.className = "actions"; row.style.marginTop = "12px"; row.appendChild(tel); row.appendChild(cb);
    box.appendChild(row); box.appendChild(pre);
    return box;
  }
  var unconnectedSent = false;
  function show(kind, h, p, extra) {
    status.hidden = false; status.className = "form-status" + (kind === "bad" ? " bad" : kind === "info" ? " info" : "");
    status.innerHTML = "<h3></h3><p></p>"; status.querySelector("h3").textContent = h; status.querySelector("p").textContent = p;
    if (extra) status.appendChild(extra);
    status.setAttribute("tabindex", "-1"); status.focus();
  }
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (busy) return;
    if (st1 && st2 && !st1.hidden) { form.querySelector("[data-next]").click(); return; }  // Enter in step 1 means "next" (Team G 5)
    if (form.elements.mt_hp && form.elements.mt_hp.value) { show("bad", M.badH, M.trapP); track("form_honeypot", {}); return; } // hidden trap field: nothing is sent; a real person still gets the phone
    var bad = validate();
    bad.sort(function (a, b) { return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1; });
    if (bad.length && st1 && st1.contains(bad[0])) goStep(1, false);
    if (bad.length) { showBad(bad[0]); track("form_invalid", { fields: bad.length, step: st1 && st1.contains(bad[0]) ? 1 : 2 }); return; }
    var wait = 2500 - (Date.now() - t0);
    if (wait > 0) { busy = true; setTimeout(function () { busy = false; form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event("submit", { cancelable: true })); }, wait); return; } // too fast for a person: send quietly a moment later
    var p = payload(), btn = form.querySelector("[type=submit]");
    var endpoint = form.dataset.endpoint;
    if (!endpoint) {
      show("info", M.offH, M.offP, resultBox(p, "form-unconnected"));
      if (!unconnectedSent) { unconnectedSent = true; track("form_submit_unconnected", { project: p.project_codes.join(",") }); }  // once per visit, not per tap
      return;
    }
    busy = true; btn.disabled = true; btn.textContent = M.sending;
    var ctl = window.AbortController ? new AbortController() : null, timer = ctl && setTimeout(function () { ctl.abort(); }, 15000);
    fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json", "Accept": "application/json" }, body: JSON.stringify(Object.assign({ _brief: brief(p) }, p)), signal: ctl ? ctl.signal : undefined })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        form.reset(); form.hidden = true;
        show("ok", M.okH, M.okP, resultBox(p, "form-success"));
        try { sessionStorage.removeItem(DK); } catch (x) {}
        track("form_submit_success", { project: p.project_codes.join(","), country: p.country_code, lead_id: p.lead_id });
      })
      .catch(function () {
        show("bad", M.badH, M.badP, resultBox(p, "form-error"));
        track("form_submit_error", {});
      })
      .then(function () { if (timer) clearTimeout(timer); busy = false; btn.disabled = false; btn.textContent = M.send; });
  });
})();

/* The slogan under the company name runs exactly from the first letter of the name to its last (Merav, 15 Nov 2026):
   measure the ink of both lines and set the slogan's letter spacing so the two widths match, on load, on resize and once fonts are in. */
(function () {
  var h = document.querySelector(".hero-os h1"); if (!h) return;
  var a = h.querySelector(".h1-a"), b = h.querySelector(".h1-b"); if (!a || !b) return;
  var cx = document.createElement("canvas").getContext("2d");
  function ink(el) {
    var r = document.createRange(), L = 1e9, R = -1e9, w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), t;
    while ((t = w.nextNode())) {
      if (t.parentElement.closest(".sr")) continue;
      var cs = getComputedStyle(t.parentElement), rtl = cs.direction === "rtl";
      cx.font = cs.fontStyle + " " + cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;
      for (var i = 0; i < t.length; i++) {
        if (/\s/.test(t.data[i])) continue; r.setStart(t, i); r.setEnd(t, i + 1); var q = r.getBoundingClientRect(); if (!q.width) continue;
        // the letter's ink, not its box: a glyph's box includes side bearings and the letter spacing, which Chrome and Safari put on its right in both directions
        var m = cx.measureText(t.data[i]), o = q.left, l = o - m.actualBoundingBoxLeft, rr = o + m.actualBoundingBoxRight;
        if (l < L) L = l; if (rr > R) R = rr;
      }
    }
    return R > L ? [L, R] : null;
  }
  function fit() {
    b.style.removeProperty("--ls"); b.style.removeProperty("margin-inline-end"); b.style.transform = "";  // measure from scratch each time
    var A = ink(a), B = ink(b); if (!A || !B) return;
    var n = Math.max(1, b.textContent.replace(/\s+$/, "").length - 1), fs = parseFloat(getComputedStyle(b).fontSize) || 16;
    var ls = parseFloat(getComputedStyle(b).letterSpacing) || 0, d = (A[1] - A[0]) - (B[1] - B[0]);
    for (var k = 0; k < 3 && Math.abs(d) > .5; k++) {
      ls += d / n; b.style.letterSpacing = ls + "px"; b.style.marginInlineEnd = (-ls) + "px";
      B = ink(b); d = (A[1] - A[0]) - (B[1] - B[0]);
    }
    var off = document.documentElement.dir === "rtl" ? A[1] - B[1] : A[0] - B[0];  // align the starting edge (right in Hebrew, left in English)
    if (Math.abs(off) > .5) b.style.transform = "translateX(" + off + "px)"; else b.style.transform = "";
    // the buttons beside the headline: their middle on the middle of the slogan line (Hanoch, 23 Nov 2026)
    var act = h.parentElement && h.parentElement.querySelector(".actions");
    if (act) {
      act.style.removeProperty("--act-lift");
      if (getComputedStyle(h.parentElement).gridTemplateColumns.split(" ").length > 1) {
        var hb = h.getBoundingClientRect().bottom, sr = b.getBoundingClientRect(), ar = act.getBoundingClientRect();
        var lift = (hb - (sr.top + sr.height / 2)) - ar.height / 2;
        act.style.setProperty("--act-lift", Math.round(lift) + "px");
      }
    }
  }
  fit(); window.addEventListener("resize", fit);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
})();

/* Office hours, live (Hanoch, 16 Nov 2026): the office in Israel is open Sunday to Thursday, 9:00 to 16:00 Israel time (opening moved from 8:00, 6 Dec 2026).
   Shows whether it is open right now and, when closed, when it opens; for a visitor in another time zone also their own time. */
(function () {
  var els = document.querySelectorAll("[data-office]"); if (!els.length || !window.Intl) return;
  var he = document.documentElement.lang === "he", OPEN = 9 * 60, CLOSE = 16 * 60, WORK = [0, 1, 2, 3, 4];  // Sun..Thu
  var DAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  var fmt; try { fmt = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Jerusalem", weekday: "short", hour: "numeric", minute: "numeric", hourCycle: "h23" }); } catch (e) { return; }
  function israelNow(d) {
    var o = {}; fmt.formatToParts(d).forEach(function (p) { o[p.type] = p.value; });
    return { day: DAYS[o.weekday], min: (parseInt(o.hour, 10) % 24) * 60 + parseInt(o.minute, 10) };
  }
  function local(ms) {  // the visitor's own clock for an instant, when their time zone differs from Israel's
    var at = new Date(ms), il = israelNow(at), mine = at.getHours() * 60 + at.getMinutes();
    if (il.min === mine && il.day === at.getDay()) return "";
    return at.toLocaleTimeString(he ? "he-IL" : "en-GB", { hour: "2-digit", minute: "2-digit" });
  }
  function state(d) {
    var n = israelNow(d), work = WORK.indexOf(n.day) > -1;
    if (work && n.min >= OPEN && n.min < CLOSE) return { open: true, until: d.getTime() + (CLOSE - n.min) * 60000 };
    var ahead = (work && n.min < OPEN) ? 0 : 1;
    while (WORK.indexOf((n.day + ahead) % 7) < 0) ahead++;
    return { open: false, ahead: ahead, day: (n.day + ahead) % 7, at: d.getTime() + (ahead * 1440 + OPEN - n.min) * 60000 };
  }
  var HE_DAY = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"], EN_DAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  function text(s) {
    if (s.open) {
      var lu = local(s.until);
      return he ? "המשרד פתוח עכשיו, עד 16:00" + (lu ? " (" + lu + " אצלכם)" : "")
                : "The office is open now, until 16:00 Israel time" + (lu ? " (" + lu + " your time)" : "");
    }
    var la = local(s.at), when = s.ahead === 0 ? (he ? "היום" : "today") : s.ahead === 1 ? (he ? "מחר" : "tomorrow") : (he ? "ביום " + HE_DAY[s.day] : "on " + EN_DAY[s.day]);
    return he ? "המשרד סגור עכשיו. נפתח " + when + " ב-9:00" + (la ? " (" + la + " אצלכם)" : "")
              : "The office is closed now. It opens " + when + " at 9:00 Israel time" + (la ? " (" + la + " your time)" : "");
  }
  function tick() {
    var s = state(new Date()), msg = text(s);
    for (var i = 0; i < els.length; i++) {
      var el = els[i], live = el.querySelector(".oh-live"), now = el.querySelector(".oh-now");
      el.setAttribute("data-state", s.open ? "open" : "closed");
      if (now.textContent !== msg) now.textContent = msg;
      live.hidden = false;
    }
  }
  tick(); setInterval(tick, 30000);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) tick(); });
})();

/* YouTube, loaded only when the visitor presses play (no YouTube request or cookie before that) */
(function () {
  [].forEach.call(document.querySelectorAll(".yt[data-yt]"), function (box) {
    var b = box.querySelector(".yt-play"); if (!b) return;
    b.addEventListener("click", function () {
      var f = document.createElement("iframe");
      f.src = "https://www.youtube-nocookie.com/embed/" + box.getAttribute("data-yt") + "?autoplay=1&rel=0&modestbranding=1&playsinline=1";
      f.title = box.getAttribute("data-title") || ""; f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen"; f.allowFullscreen = true;
      f.referrerPolicy = "strict-origin-when-cross-origin";
      box.innerHTML = ""; box.appendChild(f); box.classList.add("on"); f.focus();
    });
  });
})();

/* The gallery (Hanoch, 24 Nov 2026): the subject filter, and a full-screen viewer with previous / next, keys, swipe and the caption */
(function () {
  var gal = document.querySelector(".gal"); if (!gal) return;
  var chips = [].slice.call(gal.querySelectorAll(".gf-chip")), sets = [].slice.call(gal.querySelectorAll(".gset"));
  chips.forEach(function (c) {
    c.addEventListener("click", function () {
      var g = c.getAttribute("data-g");
      chips.forEach(function (x) { x.setAttribute("aria-pressed", x === c ? "true" : "false"); });
      sets.forEach(function (s) { s.hidden = g !== "all" && s.getAttribute("data-g") !== g; });
      var top = gal.querySelector(".gsets").getBoundingClientRect().top + window.scrollY - (gal.querySelector(".gf").offsetHeight + 90);
      if (window.scrollY > top) window.scrollTo({ top: top, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    });
  });
  var lb = document.getElementById("lb"); if (!lb) return;
  var img = lb.querySelector("img"), cap = lb.querySelector(".lb-cap"), setn = lb.querySelector(".lb-set"), num = lb.querySelector(".lb-n");
  var list = [], i = 0, back = null;
  function items() { return [].slice.call(gal.querySelectorAll(".gset:not([hidden]) .gt-open")); }
  function show(k) {
    i = (k + list.length) % list.length; var b = list[i], li = b.closest(".gt");
    img.src = b.getAttribute("data-full"); img.alt = b.querySelector("img").alt;
    cap.textContent = li.querySelector(".gt-cap").textContent; setn.textContent = b.closest(".gset").querySelector("h3").textContent;
    num.textContent = (i + 1) + " / " + list.length;
    [i + 1, i - 1].forEach(function (n) { var x = list[(n + list.length) % list.length]; if (x) { var p = new Image(); p.src = x.getAttribute("data-full"); } });
  }
  function open(b) { list = items(); back = b; lb.hidden = false; document.documentElement.classList.add("lb-open"); show(list.indexOf(b)); lb.querySelector(".lb-x").focus(); }
  function close() { lb.hidden = true; document.documentElement.classList.remove("lb-open"); img.removeAttribute("src"); if (back) back.focus(); }
  gal.addEventListener("click", function (e) { var b = e.target.closest(".gt-open"); if (b) open(b); });
  lb.querySelector(".lb-x").addEventListener("click", close);
  lb.querySelector(".lb-prev").addEventListener("click", function () { show(i - 1); });
  lb.querySelector(".lb-next").addEventListener("click", function () { show(i + 1); });
  lb.addEventListener("click", function (e) { if (e.target === lb || e.target.classList.contains("lb-fig")) close(); });
  document.addEventListener("keydown", function (e) {
    if (lb.hidden) return;
    var rtl = document.documentElement.dir === "rtl";
    if (e.key === "Escape") close();
    else if (e.key === "ArrowRight") show(rtl ? i - 1 : i + 1);
    else if (e.key === "ArrowLeft") show(rtl ? i + 1 : i - 1);
    else if (e.key === "Tab") {  // keep the focus inside the viewer
      var f = [].slice.call(lb.querySelectorAll("button")), a = f.indexOf(document.activeElement);
      e.preventDefault(); f[(a + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
  });
  var x0 = null;
  lb.addEventListener("touchstart", function (e) { x0 = e.touches[0].clientX; }, { passive: true });
  lb.addEventListener("touchend", function (e) {
    if (x0 === null) return; var dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) < 50) return;
    var rtl = document.documentElement.dir === "rtl"; show((dx < 0) !== rtl ? i + 1 : i - 1);
  });
})();

/* Phones: a step card fades out before it reaches the picture at the top, so it never covers it */
(function () {
  var sim = document.getElementById("sim"); if (!sim) return;
  var mq = window.matchMedia("(max-width: 760px) and (orientation: portrait)"), ph = sim.querySelector(".sim-ph"), cards = [].slice.call(sim.querySelectorAll(".sim-card"));
  var raf = 0;
  function run() {
    raf = 0;
    if (!mq.matches) { cards.forEach(function (c) { c.style.opacity = ""; }); return; }
    var lim = ph.getBoundingClientRect().bottom + 12;
    cards.forEach(function (c) { var t = c.getBoundingClientRect().top; c.style.opacity = t >= lim + 40 ? "" : String(Math.max(0, (t - lim) / 40)); });
  }
  window.addEventListener("scroll", function () { if (!raf) raf = requestAnimationFrame(run); }, { passive: true });
  window.addEventListener("resize", run); run();

})();

  // ---- background music (Hanoch, 7 Dec 2026): quiet, fades in, carries on from the same moment on the next page, and the round
  // button turns it off for good. Browsers block sound until the visitor touches the page, so a fresh visit opens on the entry
  // screen (gate.js, 15 Dec 2026) whose button starts the music and the film in the same moment; otherwise it starts where the
  // browser allows sound, else with the first tap or key. The volume goes through Web Audio, because iPhones ignore audio.volume
  // (it would play at full loudness there). ----
(function () {
  "use strict";
    var btn = document.getElementById("music");
    if (!btn || !window.Audio || window.self !== window.top) return;
    var KEY = "miftah-music", POS = "miftah-music-at", VOL = 0.16, au = null, fade = 0, want = true, ctx = null, gain = null;
    try { want = localStorage.getItem(KEY) !== "off"; } catch (x) {}
    btn.hidden = false;
    function label(on) { btn.setAttribute("aria-pressed", on ? "true" : "false"); btn.setAttribute("aria-label", btn.getAttribute(on ? "data-on" : "data-off")); btn.title = btn.getAttribute("aria-label"); btn.classList.toggle("on", on); }
    function vol() { return gain ? gain.gain.value : au.volume; }
    function setv(v) { if (gain) gain.gain.value = v; else au.volume = v; }
    function ramp(to, ms, done) {
      cancelAnimationFrame(fade); var from = vol(), t0 = performance.now();
      (function step(now) { var k = Math.min(1, (now - t0) / ms); setv(from + (to - from) * k); if (k < 1) fade = requestAnimationFrame(step); else if (done) done(); })(t0);
    }
    function load() {
      if (au) return au;
      au = new Audio(btn.getAttribute("data-src")); au.loop = true; au.preload = "auto"; au.volume = 0;
      var at = 0; try { at = parseFloat(sessionStorage.getItem(POS)) || 0; } catch (x) {}
      if (at) au.addEventListener("loadedmetadata", function () { try { au.currentTime = at % (au.duration || 1e9); } catch (x) {} }, { once: true });
      return au;
    }
    // only inside a tap or key (an audio context made earlier stays silent): route the sound through a gain node
    function wire() {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (gain || !AC || !au.paused) return;
      try { ctx = new AC(); var src = ctx.createMediaElementSource(au); gain = ctx.createGain(); gain.gain.value = 0; src.connect(gain); gain.connect(ctx.destination); au.volume = 1; if (ctx.resume) ctx.resume(); }
      catch (x) { gain = null; }
    }
    function play(ms) { load(); wire(); var p = au.play(); label(true); if (p && p.then) p.then(function () { ramp(VOL, ms || 2500); }, function () { label(false); }); else ramp(VOL, ms || 2500); }
    function stop() { label(false); if (au) ramp(0, 600, function () { au.pause(); }); }
    function save(v) { try { localStorage.setItem(KEY, v); } catch (x) {} }
    label(false);
    btn.addEventListener("click", function () { if (au && !au.paused && btn.classList.contains("on")) { stop(); save("off"); } else { play(); save("on"); } });
    var EV = ["pointerdown", "touchend", "click", "keydown"];
    function first(e) {
      if (e && btn.contains(e.target)) return;
      EV.forEach(function (n) { document.removeEventListener(n, first, true); });
      if (want && (!au || au.paused)) play();
    }
    var html = document.documentElement, gate = document.getElementById("gate");
    if (gate && html.classList.contains("gate-on")) {
      // the entry screen: its button starts the music (a short fade, so it is heard at once) and the film from its first frame
      load();
      var go = document.getElementById("gate-go"), quiet = document.getElementById("gate-quiet"), keep = document.activeElement;
      var close = function () {
        gate.classList.add("out");
        setTimeout(function () { html.classList.remove("gate-on"); gate.hidden = true; }, 650);
        if (keep && keep.focus && keep !== document.body) keep.focus();
      };
      go.addEventListener("click", function () {
        play(900); save("on");
        var v = document.getElementById("hero-video");
        if (v && v.getAttribute("src")) { try { v.currentTime = 0; } catch (x) {} var vp = v.play(); if (vp && vp.catch) vp.catch(function () {}); }
        close();
      });
      quiet.addEventListener("click", function () { save("off"); close(); });
      gate.addEventListener("keydown", function (e) {
        if (e.key === "Escape") { e.preventDefault(); quiet.click(); }
        else if (e.key === "Tab") { e.preventDefault(); (document.activeElement === go ? quiet : go).focus(); }
      });
      go.focus();
    } else {
      EV.forEach(function (n) { document.addEventListener(n, first, true); });
      if (want) {
        load(); var tryNow = au.play();
        if (tryNow && tryNow.then) tryNow.then(function () { label(true); ramp(VOL, 2500); EV.forEach(function (n) { document.removeEventListener(n, first, true); }); }, function () {});
      }
    }
    document.addEventListener("visibilitychange", function () {
      if (!au) return;
      if (document.hidden) au.pause(); else if (btn.classList.contains("on")) { if (ctx && ctx.resume) ctx.resume(); au.play().catch(function () {}); }
    });
    window.addEventListener("pagehide", function () { if (au) try { sessionStorage.setItem(POS, String(au.currentTime)); } catch (x) {} });
})();
