'use strict';

// Diyanet İşleri Başkanlığı verisini sunan ücretsiz, anahtarsız API.
// Uç noktalar: /sehirler/2 (Türkiye), /ilceler/{sehirId}, /vakitler/{ilceId}
// Test için EZAN_API_BASE ortam değişkeniyle adres değiştirilebilir.
const DEFAULT_BASE = 'https://ezanvakti.emushaf.net';
const TURKIYE_ULKE_ID = 2;

function createApi({ base = process.env.EZAN_API_BASE || DEFAULT_BASE, fetchImpl = globalThis.fetch, timeoutMs = 15000 } = {}) {
  async function getJson(pathname) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(base.replace(/\/+$/, '') + pathname, {
        signal: ctrl.signal,
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} (${pathname})`);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    fetchCities: () => getJson(`/sehirler/${TURKIYE_ULKE_ID}`),
    fetchDistricts: (cityId) => getJson(`/ilceler/${encodeURIComponent(cityId)}`),
    fetchTimes: (districtId) => getJson(`/vakitler/${encodeURIComponent(districtId)}`),
  };
}

module.exports = { createApi, DEFAULT_BASE };
