
// src/options/main.js
const $ = (s) => document.querySelector(s);
const lang = $("#lang");
const provider = $("#provider");
const refresh = $("#refresh");
const city = $("#city");
const country = $("#country");
const method = $("#method");

const notifyEnabled = $("#notifyEnabled");
const notifyBeforeMinutes = $("#notifyBeforeMinutes");
const badgeCountdown = $("#badgeCountdown");
const saveBtn = $("#save");
const fetchBtn = $("#fetch");
const aladhanBlock = $("#aladhanBlock");

// En üstte mevcut seçimlerin yanına ekle:
const nvapiBlock = document.getElementById("nvapiBlock");
const nvCountry = document.getElementById("nvCountry");
const nvCity = document.getElementById("nvCity");
// Manual city/country block (only for Aladhan)
const cityCountryBlock = document.getElementById("cityCountryBlock");


function toggleProviderBlocks() {
  const p = provider.value;
  aladhanBlock.style.display = (p === "aladhan") ? "block" : "none";
  nvapiBlock.style.display   = (p === "nvapi")   ? "block" : "none";
  if (cityCountryBlock) cityCountryBlock.style.display = (p === "aladhan") ? "grid" : "none";
  if (p === "nvapi") { loadNvCountries(); }
}
provider.addEventListener("change", toggleProviderBlocks);

async function load() {
  const data = await chrome.storage.local.get([
    "lang","provider","refreshMinutes",
    "city","country","method",
    "notifyEnabled","notifyBeforeMinutes","badgeCountdown",
    "nvCountryId","nvCityId"
  ]);

   // Migrate old provider value "diyanet" -> "nvapi"
  const prov = (data.provider === "diyanet") ? "nvapi" : (data.provider || "nvapi");

lang.value = data.lang || "tr";
  provider.value = prov;
  refresh.value = data.refreshMinutes || 60;
  city.value = data.city || "Istanbul";
  country.value = data.country || "Turkey";
  method.value = String(data.method || 13);
  // diyanetUrl.value = ""; // removed
  notifyEnabled.checked = (data.notifyEnabled !== false);
  notifyBeforeMinutes.value = data.notifyBeforeMinutes || 10;
  badgeCountdown.checked = (data.badgeCountdown !== false);

  toggleProviderBlocks();

  if (provider.value === "nvapi") {
    await loadNvCountries(data.nvCountryId, data.nvCityId);
  }
  
}

async function save() {
  const payload = {
     lang: lang.value,
	  provider: provider.value,
	  refreshMinutes: Number(refresh.value) || 60,
	  city: city.value.trim() || "Istanbul",
	  country: country.value.trim() || "Turkey",
	  method: Number(method.value) || 13,
	  notifyEnabled: !!notifyEnabled.checked,
	  notifyBeforeMinutes: Math.max(0, Number(notifyBeforeMinutes.value) || 10),
	  badgeCountdown: !!badgeCountdown.checked,
	  nvCountryId: nvCountry?.value || "",
	  nvCityId: nvCity?.value || ""
  };
  await chrome.storage.local.set(payload);
  alert(lang.value === "en" ? "Saved." : "Kaydedildi.");
}

// NV API yardımcıları:
async function loadNvCountries(selectedCountryId = "", selectedCityId = "") {
  try {
    nvCountry.innerHTML = "<option>Yükleniyor...</option>";
    const res = await fetch("https://nv-api.com/getCountries", { cache: "no-store" });
    if (!res.ok) throw new Error("Countries HTTP " + res.status);
    const json = await res.json();
    const countries = json?.Countries || [];
    nvCountry.innerHTML = countries.map(c => `<option value="${c.id}">${c.name}</option>`).join("");
    if (selectedCountryId) nvCountry.value = selectedCountryId;
    nvCountry.onchange = () => loadNvCities(nvCountry.value, "");
    await loadNvCities(nvCountry.value, selectedCityId);
  } catch (e) {
    nvCountry.innerHTML = "<option>Hata</option>";
    console.error("loadNvCountries", e);
  }
}

async function loadNvCities(countryId, selectedCityId = "") {
  try {
    nvCity.innerHTML = "<option>Yükleniyor...</option>";
    const res = await fetch(`https://nv-api.com/getCities/${encodeURIComponent(countryId)}`, { cache: "no-store" });
    if (!res.ok) throw new Error("Cities HTTP " + res.status);
    const json = await res.json();
    const cities = json?.Cities || [];
    nvCity.innerHTML = cities.map(c => `<option value="${c.id}">${c.name}</option>`).join("");
    if (selectedCityId) nvCity.value = selectedCityId;
  } catch (e) {
    nvCity.innerHTML = "<option>Hata</option>";
    console.error("loadNvCities", e);
  }
}

async function triggerFetch() {
  const stamp = Date.now();
  await chrome.storage.local.set({ _manualFetch: stamp });
  const { method: m } = await chrome.storage.local.get(["method"]);
  await chrome.storage.local.set({ method: (m === 13 ? 3 : 13) });
  await chrome.storage.local.set({ method: m });
  alert(lang.value === "en" ? "Refresh triggered." : "Güncelleme tetiklendi.");
}

saveBtn.addEventListener("click", save);
fetchBtn.addEventListener("click", triggerFetch);
load();
