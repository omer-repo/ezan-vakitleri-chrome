// src/sw/background.js
// ——— Genel ayarlar ———
const DEFAULTS = {
  city: "Istanbul",
  country: "Turkey",
  method: 13,
  refreshMinutes: 60,
  provider: "nvapi",     // default is now Diyanet (NV API)
  nvCountryId: "185",   // NV API varsayılan ülke: Türkiye
  nvCityId: "",         // NV API şehir/ilçe id
  lang: "tr",           // "tr" | "en"
  notifyEnabled: true,
  notifyBeforeMinutes: 10,
  badgeCountdown: true
};

// Yardımcı: YYYY-MM-DD (yerel) üret
function localYMD(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const da = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${da}`;
}

const STORAGE_KEYS = [
  "city","country","method","refreshMinutes",
  "provider","nvCountryId","nvCityId",
  "lang",
  "notifyEnabled","notifyBeforeMinutes","badgeCountdown",
  "prayerTimes","lastUpdated"
];

const LABELS = {
  tr: {
    order: [["İmsak","İMS"],["Güneş","GÜN"],["Öğle","ÖĞL"],["İkindi","İKN"],["Akşam","AKŞ"],["Yatsı","YAT"]],
    notifPrefix: "Ezan vakti"
  },
  en: {
    order: [["Fajr","FJR"],["Sunrise","SUN"],["Dhuhr","DHR"],["Asr","ASR"],["Maghrib","MAG"],["Isha","ISH"]],
    notifPrefix: "Prayer time"
  }
};

// ——— Kurulum / Başlangıç ———
chrome.runtime.onInstalled.addListener(async () => {
  await ensureDefaults();
  await setupHourlyAlarm();
  await setupMinuteTick();
  await fetchAndStore();
  const { prayerTimes, lang } = await chrome.storage.local.get(["prayerTimes","lang"]);
  if (prayerTimes) await updateBadge(prayerTimes, lang || "tr");
});

chrome.runtime.onStartup.addListener(async () => {
  await setupMinuteTick();
  const { prayerTimes, lang } = await chrome.storage.local.get(["prayerTimes","lang"]);
  if (prayerTimes) {
    await updateBadge(prayerTimes, lang || "tr");
  } else {
    await fetchAndStore();
  }
});

// ——— Alarmlar ———
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === "fetchTimes") {
    await fetchAndStore();
    return;
  }
  if (alarm.name === "badgeTick") {
    const { prayerTimes, lang, badgeCountdown } = await chrome.storage.local.get(["prayerTimes","lang","badgeCountdown"]);
    if (prayerTimes && badgeCountdown) await updateBadge(prayerTimes, lang || "tr");
    return;
  }
  if (alarm.name.startsWith("notify_")) {
    const key = alarm.name.replace("notify_", "");
    const { notifyEnabled, lang } = await chrome.storage.local.get(["notifyEnabled","lang"]);
    if (!notifyEnabled) return;
    const dict = LABELS[lang || "tr"] || LABELS.tr;
    let full = key;
    for (const [name, abbr] of dict.order) {
      if (abbr === key) { full = name; break; }
    }
    chrome.notifications.create({
      type: "basic",
      iconUrl: "../../assets/icons/icon-128.png",
      title: dict.notifPrefix,
      message: `${full} için hatırlatma.`,
      priority: 1
    });
  }
});

// ——— Ayar değişimleri ———
chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== "local") return;
  const keys = Object.keys(changes);

  if (keys.some(k => ["city","country","method","provider","nvCountryId","nvCityId"].includes(k))) {
    await fetchAndStore();
  }

  if (keys.includes("badgeCountdown") || keys.includes("lang")) {
    const { prayerTimes, lang } = await chrome.storage.local.get(["prayerTimes","lang"]);
    if (prayerTimes) await updateBadge(prayerTimes, lang || "tr");
  }

  if (keys.some(k => ["notifyEnabled","notifyBeforeMinutes"].includes(k))) {
    await scheduleNotificationAlarms();
  }
});

// ——— Yardımcı kurulum fonksiyonları ———
async function ensureDefaults() {
  const current = await chrome.storage.local.get(STORAGE_KEYS);
  const init = {};
  for (const [k, v] of Object.entries(DEFAULTS)) {
    if (current[k] === undefined) init[k] = v;
  }
  if (Object.keys(init).length) await chrome.storage.local.set(init);

  // Migrate old provider "diyanet" -> "nvapi"
  if (current.provider === "diyanet") {
    await chrome.storage.local.set({ provider: "nvapi" });
  }
}

async function setupHourlyAlarm() {
  const { refreshMinutes = DEFAULTS.refreshMinutes } = await chrome.storage.local.get(["refreshMinutes"]);
  chrome.alarms.create("fetchTimes", { periodInMinutes: Number(refreshMinutes) || DEFAULTS.refreshMinutes });
}

async function setupMinuteTick() {
  await chrome.alarms.clear("badgeTick");
  chrome.alarms.create("badgeTick", { periodInMinutes: 1 });
}

// ——— Veri çekme ———
async function fetchAndStore() {
  try {
    const cfg = await chrome.storage.local.get([
      "provider","city","country","method","nvCityId","lang"
    ]);

    // Migrate at fetch time too (safety)
    if (cfg.provider === "diyanet") {
      cfg.provider = "nvapi";
      await chrome.storage.local.set({ provider: "nvapi" });
    }

    const data = await fetchFromProvider(cfg);
    const normalized = normalizeBothLanguages(data);
    await chrome.storage.local.set({ prayerTimes: normalized, lastUpdated: Date.now() });
    await updateBadge(normalized, cfg.lang || "tr");
    await scheduleNotificationAlarms();
  } catch (e) {
    console.error("fetchAndStore error:", e);
    await chrome.action.setBadgeText({ text: "!" });
    await chrome.action.setBadgeBackgroundColor({ color: "#d32f2f" });
  }
}

// Sağlayıcıya göre veriyi getir
async function fetchFromProvider(cfg) {
  // Treat legacy "diyanet" as nvapi (already migrated, but double-guard)
  if (cfg.provider === "diyanet") cfg.provider = "nvapi";

  if (cfg.provider === "nvapi") {
    if (!cfg.nvCityId) throw new Error("NV API: Şehir/ilçe seçilmemiş.");
    const res = await fetch(`https://nv-api.com/getTimes/${encodeURIComponent(cfg.nvCityId)}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`NV API HTTP ${res.status}`);
    const json = await res.json();
    const today = localYMD();
    const arr = Array.isArray(json.PrayerTimes) ? json.PrayerTimes : [];
    const todayRec = arr.find(x => x.date === today) || arr[0];
    if (!todayRec) throw new Error("NV API: Bugüne ait kayıt bulunamadı.");
    return {
      "İmsak":  todayRec.imsak,
      "Güneş":  todayRec.gunes,
      "Öğle":   todayRec.ogle,
      "İkindi": todayRec.ikindi,
      "Akşam":  todayRec.aksam,
      "Yatsı":  todayRec.yatsi
    };
  } else {
    // Aladhan (default fallback)
    const url = new URL("https://api.aladhan.com/v1/timingsByCity");
    url.searchParams.set("city", cfg.city || DEFAULTS.city);
    url.searchParams.set("country", cfg.country || DEFAULTS.country);
    url.searchParams.set("method", String(cfg.method || DEFAULTS.method));
    const res = await fetch(url.toString(), { cache: "no-store" });
    if (!res.ok) throw new Error(`Aladhan HTTP ${res.status}`);
    const json = await res.json();
    return json?.data?.timings || {};
  }
}

// ——— Normalize ———
function normalizeBothLanguages(timings) {
  const getTime = (val) => String(val || "").split(" ")[0];
  const en = {
    Fajr:    getTime(timings.Fajr),
    Sunrise: getTime(timings.Sunrise),
    Dhuhr:   getTime(timings.Dhuhr),
    Asr:     getTime(timings.Asr),
    Maghrib: getTime(timings.Maghrib),
    Isha:    getTime(timings.Isha)
  };
  const tr = {
    "İmsak":  getTime(timings["İmsak"]),
    "Güneş":  getTime(timings["Güneş"]),
    "Öğle":   getTime(timings["Öğle"]),
    "İkindi": getTime(timings["İkindi"]),
    "Akşam":  getTime(timings["Akşam"]),
    "Yatsı":  getTime(timings["Yatsı"])
  };
  const en2tr = { Fajr:"İmsak", Sunrise:"Güneş", Dhuhr:"Öğle", Asr:"İkindi", Maghrib:"Akşam", Isha:"Yatsı" };
  const tr2en = Object.fromEntries(Object.entries(en2tr).map(([k,v]) => [v,k]));
  const trFilled = { ...tr };
  for (const [e, t] of Object.entries(en2tr)) if (!trFilled[t] && en[e]) trFilled[t] = en[e];
  const enFilled = { ...en };
  for (const [t, e] of Object.entries(tr2en)) if (!enFilled[e] && trFilled[t]) enFilled[e] = trFilled[t];
  return { tr: trFilled, en: enFilled };
}

// ——— Rozet ———
async function updateBadge(prayerTimesBoth, lang) {
  const dict = LABELS[lang || "tr"] || LABELS.tr;
  const next = computeNextPrayer(prayerTimesBoth, lang);
  const { badgeCountdown } = await chrome.storage.local.get(["badgeCountdown"]);
  let text = "";
  if (badgeCountdown && next) {
    const rem = remainingMs(next.time);
    text = formatBadgeTime(rem);
  } else {
    text = next?.abbr || "";
  }
  await chrome.action.setBadgeText({ text });
  await chrome.action.setBadgeBackgroundColor({ color: badgeColor(text) });
}

function computeNextPrayer(prayerTimesBoth, lang) {
  const dict = LABELS[lang || "tr"] || LABELS.tr;
  const times = (lang === "en") ? prayerTimesBoth?.en : prayerTimesBoth?.tr;
  if (!times) return null;
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  let first = null;
  for (const [name, abbr] of dict.order) {
    const t = times[name]; if (!t) continue;
    const [hh, mm] = t.split(":").map(Number);
    const m = hh * 60 + mm;
    if (m >= nowMin) return { name, abbr, time: t };
    if (!first) first = { name, abbr, time: t };
  }
  return first;
}

function remainingMs(hhmm) {
  if (!hhmm) return 0;
  const now = new Date();
  const [hh, mm] = hhmm.split(":").map(Number);
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh || 0, mm || 0, 0, 0).getTime();
  let diff = target - now.getTime();
  if (diff < 0) diff += 24 * 60 * 60 * 1000;
  return diff;
}

function formatBadgeTime(ms) {
  const min = Math.max(0, Math.floor(ms / 60000));
  if (min >= 60) {
    const h = Math.floor(min / 60);
    return h >= 10 ? "9+" : `${h}h`; // 2-3 char
  }
  return min < 10 ? `${min}m` : `${min}`;
}

function badgeColor(text) {
  // <10 dk kırmızı, <30 dk turuncu, aksi halde mavi
  if (text.endsWith("m")) {
    const n = parseInt(text, 10) || 0;
    if (n < 10) return "#d32f2f";
    if (n < 30) return "#f59e0b";
  }
  return "#1f6feb";
}

// ——— Bildirim zamanlayıcıları ———
async function scheduleNotificationAlarms() {
  const { notifyEnabled, notifyBeforeMinutes, lang, prayerTimes } =
    await chrome.storage.local.get(["notifyEnabled","notifyBeforeMinutes","lang","prayerTimes"]);

  const existing = await chrome.alarms.getAll();
  for (const a of existing) {
    if (a.name.startsWith("notify_")) chrome.alarms.clear(a.name);
  }
  if (!notifyEnabled || !prayerTimes) return;

  const dict = LABELS[lang || "tr"] || LABELS.tr;
  const times = (lang === "en") ? prayerTimes.en : prayerTimes.tr;
  const before = Math.max(0, Number(notifyBeforeMinutes) || 10);

  const today = new Date();
  const Y = today.getFullYear(), M = today.getMonth(), D = today.getDate();

  for (const [name, abbr] of dict.order) {
    const t = times[name]; if (!t) continue;
    const [hh, mm] = t.split(":").map(Number);
    if (!Number.isFinite(hh) || !Number.isFinite(mm)) continue;
    const when = new Date(Y, M, D, hh, mm, 0, 0).getTime() - before * 60000;
    chrome.alarms.create(`notify_${abbr}`, { when: Math.max(Date.now() + 1000, when) });
  }
}
