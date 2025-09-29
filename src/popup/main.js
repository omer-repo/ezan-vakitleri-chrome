// src/popup/main.js
const list = document.getElementById("list");
const updated = document.getElementById("updated");
const cityEl = document.getElementById("city");
const nextLabel = document.getElementById("nextLabel");
const countdownEl = document.getElementById("countdown");
const langSel = document.getElementById("langSel");
const titleEl = document.getElementById("title");

const I18N = {
  tr: {
    title: "Ezan Vakitleri",
    updated: "Güncellenme",
    next: "Sıradaki vakit"
  },
  en: {
    title: "Prayer Times",
    updated: "Updated",
    next: "Next prayer"
  }
};

let state = { lang: "tr", prayerTimes: null, lastUpdated: null };

init();

async function init() {
  await loadData();
  render();
  startTicker();
  langSel.addEventListener("change", onLangChange);
}

async function loadData() {
  const data = await chrome.storage.local.get(["prayerTimes","lastUpdated","city","country","lang"]);
  state.lang = data.lang || "tr";
  state.prayerTimes = data.prayerTimes || null;
  state.lastUpdated = data.lastUpdated || null;
  state.city = data.city || "Istanbul";
  state.country = data.country || "Turkey";
  langSel.value = state.lang;
}

function render() {
  const t = I18N[state.lang] || I18N.tr;
  titleEl.textContent = t.title;
  cityEl.textContent = `${state.city}, ${state.country}`;
  updated.textContent = state.lastUpdated ? `${t.updated}: ${new Date(state.lastUpdated).toLocaleString()}` : "";

  list.innerHTML = "";
  const times = state.lang === "en" ? state.prayerTimes?.en : state.prayerTimes?.tr;
  if (times) {
    // Render in the canonical order
    const dict = getDict(state.lang);
    for (const [name] of dict) {
      const time = times[name];
      if (!time) continue;
      const li = document.createElement("li");
      const label = document.createElement("span");
      label.textContent = name;
      const val = document.createElement("strong");
      val.textContent = time;
      li.appendChild(label);
      li.appendChild(val);
      list.appendChild(li);
    }
  } else {
    const li = document.createElement("li");
    li.textContent = state.lang === "en" ? "No data yet." : "Veri yok.";
    list.appendChild(li);
  }
  updateCountdownLabel();
}

function onLangChange() {
  const lang = langSel.value;
  chrome.storage.local.set({ lang });
  state.lang = lang;
  render();
}

function updateCountdownLabel() {
  const dict = getDict(state.lang);
  const next = computeNext(state.prayerTimes, state.lang);
  if (!next) {
    nextLabel.textContent = "";
    return;
  }
  nextLabel.textContent = `${(I18N[state.lang]||I18N.tr).next}: ${next.name} (${next.time})`;
}

function startTicker() {
  tick();
  setInterval(tick, 1000);
}

function tick() {
  const next = computeNext(state.prayerTimes, state.lang);
  if (!next) {
    countdownEl.textContent = "--:--:--";
    return;
  }
  const now = new Date();
  const [hh, mm] = next.time.split(":").map(Number);
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0, 0).getTime();
  let diff = target - now.getTime();
  if (diff < 0) diff += 24*60*60*1000; // wrap to next day
  countdownEl.textContent = fmtHMS(diff);
}

function fmtHMS(ms) {
  const sec = Math.floor(ms/1000);
  const h = Math.floor(sec/3600);
  const m = Math.floor((sec%3600)/60);
  const s = sec%60;
  const pad = (n)=> String(n).padStart(2,"0");
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

function getDict(lang) {
  const dictTR = [
    ["İmsak","İMS"],
    ["Güneş","GÜN"],
    ["Öğle","ÖĞL"],
    ["İkindi","İKN"],
    ["Akşam","AKŞ"],
    ["Yatsı","YAT"]
  ];
  const dictEN = [
    ["Fajr","FJR"],
    ["Sunrise","SUN"],
    ["Dhuhr","DHR"],
    ["Asr","ASR"],
    ["Maghrib","MAG"],
    ["Isha","ISH"]
  ];
  return lang === "en" ? dictEN : dictTR;
}

function computeNext(prayerTimesBoth, lang) {
  const times = (lang === "en") ? prayerTimesBoth?.en : prayerTimesBoth?.tr;
  if (!times) return null;
  const dict = getDict(lang);
  const now = new Date();
  const nowMin = now.getHours()*60 + now.getMinutes();
  let first = null;
  for (const [name, abbr] of dict) {
    const t = times[name];
    if (!t) continue;
    const [hh, mm] = t.split(":").map(Number);
    const m = hh*60+mm;
    if (m >= nowMin) return { name, time: t };
    if (!first) first = { name, time: t };
  }
  return first;
}