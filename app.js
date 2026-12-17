/* SMART CHANNELS PRO - local M3U filtering engine */
"use strict";

const $ = (id) => document.getElementById(id);
let activeSource = "file";
let sourceText = "";
let sourceLabel = "";
let filteredM3U = "";
let lastStats = null;

const SPORTS_TERMS = [
  "sport","sports","sports hd","bein","be in","ssc","abu dhabi sports","ad sport",
  "dubai sports","ksa sports","saudi sports","thmanyah","ثمانية","stc sport","stc sports",
  "shahid sport","shahid sports","alkass","al kass","الكأس","الرياضية","رياضة","رياضي",
  "قنوات رياضية","دبي الرياضية","أبوظبي الرياضية","ابوظبي الرياضية","السعودية الرياضية",
  "الكويت الرياضية","قطر الرياضية","عمان الرياضية","البحرين الرياضية","الأردن الرياضية",
  "الشارقة الرياضية","الشارقه الرياضيه","الشارقة","الجزيرة الرياضية","الرياضية المغربية",
  "الرياضية التونسية","الرياضية الجزائرية","الرياضية العراقية","الرياضية المصرية",
  "football","soccer","tennis","basketball","cricket","golf","motorsport","racing",
  "eurosport","fox sports","espn","dazn","sky sports","supersport","tnt sports",
  "sport tv","eleven sports","canal+ sport","canal plus sport","arena sport",
  "match tv","setanta","willow","astro super sport","tsn","sportsnet","f1"
];

const ARABIC_SPORTS_TERMS = [
  "bein","be in","ssc","abu dhabi sports","ad sport","dubai sports","ksa sports",
  "saudi sports","thmanyah","ثمانية","stc sport","stc sports","shahid sport",
  "alkass","al kass","الكأس","الرياضية","رياضة","رياضي","دبي الرياضية",
  "أبوظبي الرياضية","ابوظبي الرياضية","السعودية الرياضية","الكويت الرياضية",
  "قطر الرياضية","عمان الرياضية","البحرين الرياضية","الأردن الرياضية",
  "الشارقة الرياضية","الشارقه الرياضيه","الجزيرة الرياضية","الرياضية المغربية",
  "الرياضية التونسية","الرياضية الجزائرية","الرياضية العراقية","الرياضية المصرية"
];

const ARABIC_HINTS = [
  "arab","arabic","العربية","عربي","عربية","السعودية","السعودي","الإمارات","الامارات",
  "الكويت","قطر","عمان","البحرين","الأردن","الاردن","العراق","مصر","المغرب","تونس",
  "الجزائر","لبنان","سوريا","فلسطين","اليمن","ليبيا","السودان","موريتانيا","الشارقة",
  "دبي","أبوظبي","ابوظبي","القاهرة","الرياض","جدة","عربي"
];

const ADULT_TERMS = [
  "xxx","porn","porno","pornography","adult","adults","erotic","sex channel",
  "sex tv","hustler","playboy","penthouse","brazzers","naughty","hot adult",
  "18+","21+","للكبار فقط","للبالغين","اباحي","إباحي","إباحية","جنس","إغراء",
  "قناة للكبار","قنوات للكبار","افلام للكبار","أفلام للكبار"
];

const US_CANADA_TERMS = [
  "united states","united states of america","usa","u.s.a.","canada","canadian",
  "الولايات المتحدة","امريكا","أمريكا","كندا","كندي","كندية"
];

function norm(s) {
  return (s || "").toString().toLowerCase()
    .normalize("NFKC")
    .replace(/[إأآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/[ـ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
function includesAny(text, terms) {
  const t = norm(text);
  return terms.some(term => t.includes(norm(term)));
}
function isAdult(text) { return includesAny(text, ADULT_TERMS); }

function countryMetadataText(name, group, attrs) {
  // Country exclusion uses explicit country metadata and clear country labels only.
  // It deliberately avoids excluding every channel containing "US" as two letters.
  return [name, group, attrs].join(" ");
}
function isUSorCanada(name, group, attrs) {
  const text = norm(countryMetadataText(name, group, attrs));
  if (US_CANADA_TERMS.some(term => text.includes(norm(term)))) return true;
  // Common country flags/codes when present as explicit metadata tokens.
  const explicitCode = /(?:^|[\s|()[\]_-])(us|usa|ca|can)(?:$|[\s|()[\]_-])/i;
  return explicitCode.test(text);
}

function parseM3U(text) {
  const lines = text.replace(/^\uFEFF/, "").replace(/\r/g, "").split("\n");
  const entries = [];
  let header = "#EXTM3U";
  let pending = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#EXTM3U")) { header = raw; continue; }
    if (line.startsWith("#EXTINF")) {
      if (pending.length) pending = [];
      pending.push(raw);
    } else if (line.startsWith("#")) {
      if (pending.length) pending.push(raw);
    } else {
      if (pending.length) {
        const meta = pending.find(x => x.startsWith("#EXTINF")) || "";
        const name = (meta.split(",").slice(1).join(",").trim()) || line;
        const group = (meta.match(/group-title="([^"]*)"/i) || [,""])[1];
        const attrs = meta;
        entries.push({ lines: [...pending, raw], name, group, attrs, url: raw });
      } else {
        // Keep valid URL entries even if provider omitted EXTINF.
        entries.push({ lines: [raw], name: raw, group: "", attrs: "", url: raw });
      }
      pending = [];
    }
  }
  return { header, entries };
}

function matchesMode(entry, mode) {
  const text = `${entry.name} ${entry.group} ${entry.attrs}`;
  const arabicSports = includesAny(text, ARABIC_SPORTS_TERMS);
  if (mode === "arabic_sports_plus") {
    return arabicSports || includesAny(text, ["thmanyah","ثمانية","stc","شاهد","shahid"]);
  }
  if (mode === "arabic_all") {
    return arabicSports || includesAny(text, ARABIC_HINTS) || /[\u0600-\u06FF]/.test(text);
  }
  if (mode === "all_sports") {
    return includesAny(text, SPORTS_TERMS) || /(?:^|[\s|_-])sports?(?:$|[\s|_-])/i.test(text);
  }
  return false;
}

function filterPlaylist(text, mode) {
  const parsed = parseM3U(text);
  const kept = [];
  let removedAdult = 0, removedCountry = 0, removedMode = 0;
  for (const entry of parsed.entries) {
    const metadata = `${entry.name} ${entry.group} ${entry.attrs}`;
    if (isAdult(metadata)) { removedAdult++; continue; }
    if (isUSorCanada(entry.name, entry.group, entry.attrs)) { removedCountry++; continue; }
    if (!matchesMode(entry, mode)) { removedMode++; continue; }
    kept.push(entry);
  }
  const output = [parsed.header];
  kept.forEach(e => output.push(...e.lines));
  return {
    text: output.join("\n") + "\n",
    input: parsed.entries.length,
    output: kept.length,
    removedAdult,
    removedCountry,
    removedMode,
    kept
  };
}

function setStatus(message, isError=false) {
  $("status").textContent = message;
  $("status").style.color = isError ? "#ff9999" : "";
}
function setSource(source) {
  activeSource = source;
  document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b.dataset.source === source));
  ["file","url","xtream","stalker"].forEach(s => $(s+"Source").classList.toggle("hidden", s !== source));
}
document.querySelectorAll(".tab").forEach(btn => btn.addEventListener("click", () => setSource(btn.dataset.source)));
document.querySelectorAll('input[name="filterMode"]').forEach(r => r.addEventListener("change", () => {
  document.querySelectorAll(".test-card").forEach(c => c.classList.toggle("selected", c.querySelector("input").checked));
}));

$("playlistFile").addEventListener("change", async e => {
  const file = e.target.files?.[0];
  if (!file) return;
  sourceText = await file.text();
  sourceLabel = file.name;
  $("fileName").textContent = `${file.name} · ${(file.size/1024).toFixed(1)} KB`;
  setStatus("تم تحميل الملف. اختر اختبار الفلترة.");
});

async function fetchText(url) {
  const response = await fetch(url, { method: "GET", cache: "no-store" });
  if (!response.ok) throw new Error(`تعذر جلب القائمة: HTTP ${response.status}`);
  return await response.text();
}
function buildXtreamUrl() {
  const host = $("xtHost").value.trim().replace(/\/+$/, "");
  const user = $("xtUser").value.trim();
  const pass = $("xtPass").value;
  if (!host || !user || !pass) throw new Error("أدخل عنوان الخادم واسم المستخدم وكلمة المرور.");
  const url = new URL(host);
  url.pathname = url.pathname.replace(/\/+$/, "") + "/get.php";
  url.search = new URLSearchParams({ username:user, password:pass, type:"m3u_plus", output:"ts" }).toString();
  return url.toString();
}
async function loadCurrentSource() {
  if (activeSource === "file") {
    if (!sourceText) throw new Error("اختر ملف M3U أولاً.");
    return sourceText;
  }
  if (activeSource === "url") {
    const url = $("playlistUrl").value.trim();
    if (!url) throw new Error("أدخل رابط M3U.");
    sourceLabel = "رابط M3U";
    return await fetchText(url);
  }
  if (activeSource === "xtream") {
    sourceLabel = "Xtream";
    return await fetchText(buildXtreamUrl());
  }
  throw new Error("مصدر Stalker غير مفعّل في هذه النسخة. يحتاج وسيطاً خلفياً آمناً بسبب المصادقة وقيود المتصفح.");
}

const MODE_LABELS = {
  arabic_sports_plus: "الرياضية العربية + Thmanyah وSTC وShahid",
  arabic_all: "القنوات العربية + الرياضية العربية",
  all_sports: "القنوات الرياضية الشاملة باستثناء الولايات المتحدة وكندا"
};

$("runBtn").addEventListener("click", async () => {
  $("runBtn").disabled = true;
  $("progressWrap").classList.remove("hidden");
  $("progressBar").style.width = "12%";
  setStatus("جارٍ قراءة القائمة...");
  try {
    const text = await loadCurrentSource();
    $("progressBar").style.width = "48%";
    await new Promise(resolve => setTimeout(resolve, 30));
    const mode = document.querySelector('input[name="filterMode"]:checked').value;
    const result = filterPlaylist(text, mode);
    $("progressBar").style.width = "100%";
    filteredM3U = result.text;
    lastStats = result;
    $("resultsPanel").classList.remove("hidden");
    $("resultDescription").textContent = `${MODE_LABELS[mode]} · المصدر: ${sourceLabel || "قائمة محلية"}`;
    $("resultCount").textContent = result.output;
    $("inputCount").textContent = result.input;
    $("outputCount").textContent = result.output;
    $("removedCount").textContent = result.input - result.output;
    $("preview").innerHTML = "";
    result.kept.slice(0, 100).forEach(entry => {
      const item = document.createElement("div");
      item.className = "preview-item";
      const strong = document.createElement("strong");
      strong.textContent = entry.name;
      const small = document.createElement("span");
      small.textContent = entry.group ? `المجموعة: ${entry.group}` : "بدون مجموعة";
      item.append(strong, small);
      $("preview").append(item);
    });
    setStatus(result.output ? "اكتملت الفلترة بنجاح." : "اكتملت الفلترة، لكن لم يتم العثور على قنوات مطابقة.");
    $("resultsPanel").scrollIntoView({behavior:"smooth", block:"start"});
  } catch (err) {
    setStatus(err.message || "حدث خطأ غير معروف.", true);
  } finally {
    $("runBtn").disabled = false;
    setTimeout(() => $("progressWrap").classList.add("hidden"), 900);
  }
});

$("downloadBtn").addEventListener("click", () => {
  if (!filteredM3U) return;
  const blob = new Blob([filteredM3U], {type:"audio/x-mpegurl;charset=utf-8"});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "SMART_CHANNELS_PRO_filtered.m3u";
  document.body.append(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
});
$("copyBtn").addEventListener("click", async () => {
  if (!lastStats) return;
  const summary = `SMART CHANNELS PRO\nالنتيجة: ${lastStats.output}\nالأصلية: ${lastStats.input}\nالمستبعدة بسبب محتوى الكبار: ${lastStats.removedAdult}\nالمستبعدة بسبب البلد: ${lastStats.removedCountry}\nغير المطابقة للاختبار: ${lastStats.removedMode}`;
  try { await navigator.clipboard.writeText(summary); setStatus("تم نسخ ملخص النتائج."); }
  catch { setStatus("تعذر النسخ تلقائياً؛ يمكنك نسخ الأرقام من شاشة النتائج.", true); }
});

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./service-worker.js").catch(() => {}));
}

// GitHub Gist upload: token is used only in-memory and is never persisted.
let lastGistUrl = "";
const gistUploadBtn = $("gistUploadBtn");
if (gistUploadBtn) {
  gistUploadBtn.addEventListener("click", async () => {
    const tokenInput = $("gistToken");
    const status = $("gistStatus");
    const token = tokenInput.value.trim();
    if (!filteredM3U) {
      status.textContent = "نفّذ الفلترة أولاً قبل رفع النتيجة.";
      return;
    }
    if (!token) {
      status.textContent = "أدخل GitHub Token أولاً.";
      return;
    }
    const accepted = window.confirm(
      "تنبيه: ملف M3U قد يحتوي على روابط تتضمن بيانات وصول لاشتراكك. سيتم رفع الملف إلى Secret Gist؛ لكنه ليس خاصاً، وأي شخص يملك الرابط يستطيع مشاهدته. هل تريد المتابعة؟"
    );
    if (!accepted) return;

    gistUploadBtn.disabled = true;
    gistUploadBtn.textContent = "جارٍ الرفع...";
    status.textContent = "جارٍ الاتصال بـ GitHub...";
    $("gistLinkWrap").classList.add("hidden");
    try {
      const response = await fetch("https://api.github.com/gists", {
        method: "POST",
        headers: {
          "Accept": "application/vnd.github+json",
          "Authorization": `Bearer ${token}`,
          "X-GitHub-Api-Version": "2022-11-28",
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          description: "SMART CHANNELS PRO - Filtered M3U",
          public: false,
          files: {
            "SMART_CHANNELS_PRO_filtered.m3u": { content: filteredM3U }
          }
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 401) throw new Error("Token غير صحيح أو منتهي. أنشئ Token بصلاحية gist.");
        if (response.status === 403) throw new Error("رفض GitHub الطلب. تحقق من صلاحية gist وحدود الحساب.");
        throw new Error(data.message || `فشل الرفع (HTTP ${response.status}).`);
      }
      if (!data.html_url) throw new Error("تم استلام رد غير مكتمل من GitHub.");
      lastGistUrl = data.html_url;
      $("gistLink").href = lastGistUrl;
      $("gistLink").textContent = "فتح Gist المرفوع";
      $("gistLinkWrap").classList.remove("hidden");
      status.textContent = "تم رفع ملف M3U بنجاح.";
      tokenInput.value = "";
    } catch (error) {
      status.textContent = error.message || "تعذر رفع الملف. تحقق من الاتصال وحاول مجدداً.";
    } finally {
      gistUploadBtn.disabled = false;
      gistUploadBtn.textContent = "رفع ملف M3U إلى Gist";
    }
  });
}

const gistCopyBtn = $("gistCopyBtn");
if (gistCopyBtn) {
  gistCopyBtn.addEventListener("click", async () => {
    if (!lastGistUrl) return;
    try {
      await navigator.clipboard.writeText(lastGistUrl);
      $("gistStatus").textContent = "تم نسخ رابط Gist.";
    } catch {
      $("gistStatus").textContent = lastGistUrl;
    }
  });
}

