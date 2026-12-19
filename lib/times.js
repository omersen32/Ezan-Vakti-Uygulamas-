'use strict';

// Saf (Electron'dan bağımsız) vakit hesapları. Diyanet vakitleri Türkiye saatindedir
// (UTC+3, 2016'dan beri yaz/kış saati yok); bu yüzden bilgisayarın saat diliminden
// bağımsız olarak +03:00 sabit ofsetiyle çözümlenir.

const PRAYERS = [
  { key: 'Imsak', name: 'İmsak', dative: "İmsak'a" },
  { key: 'Gunes', name: 'Güneş', dative: "Güneş'e" },
  { key: 'Ogle', name: 'Öğle', dative: "Öğle'ye" },
  { key: 'Ikindi', name: 'İkindi', dative: "İkindi'ye" },
  { key: 'Aksam', name: 'Akşam', dative: "Akşam'a" },
  { key: 'Yatsi', name: 'Yatsı', dative: "Yatsı'ya" },
];

const TR_OFFSET_MS = 3 * 3600 * 1000;
const MIN = 60 * 1000;

const pad = (n) => String(n).padStart(2, '0');

function parseDate(s) {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(s || '').trim());
  return m ? { d: +m[1], m: +m[2], y: +m[3] } : null;
}

function normalizeTime(s) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(s || '').trim());
  if (!m) return null;
  const h = +m[1];
  const mi = +m[2];
  if (h > 23 || mi > 59) return null;
  return `${pad(h)}:${pad(mi)}`;
}

/** 'dd.MM.yyyy' + 'HH:mm' (Türkiye saati) -> epoch ms; geçersizse null. */
function instant(dateStr, hhmm) {
  const dt = parseDate(dateStr);
  const t = normalizeTime(hhmm);
  if (!dt || !t) return null;
  const [h, mi] = t.split(':').map(Number);
  return Date.UTC(dt.y, dt.m - 1, dt.d, h, mi) - TR_OFFSET_MS;
}

/** epoch ms -> Türkiye takvimine göre 'dd.MM.yyyy' */
function turkeyDate(ms) {
  const d = new Date(ms + TR_OFFSET_MS);
  return `${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`;
}

/** API yanıtını (dizi) sadece gereken alanlara indirger; bozuk günleri atar. */
function normalizeDays(raw) {
  if (!Array.isArray(raw)) throw new Error('Beklenmeyen API yanıtı');
  const days = [];
  for (const r of raw) {
    if (!r || !parseDate(r.MiladiTarihKisa)) continue;
    const day = {
      MiladiTarihKisa: r.MiladiTarihKisa.trim(),
      MiladiTarihUzun: r.MiladiTarihUzun || '',
      HicriTarihUzun: r.HicriTarihUzun || '',
    };
    let ok = true;
    for (const p of PRAYERS) {
      const t = normalizeTime(r[p.key]);
      if (!t) { ok = false; break; }
      day[p.key] = t;
    }
    if (ok) days.push(day);
  }
  days.sort((a, b) => instant(a.MiladiTarihKisa, '00:00') - instant(b.MiladiTarihKisa, '00:00'));
  return days;
}

/** Tüm günlerin vakitlerini zaman sırasına dizer. */
function buildTimeline(days, { countSunrise = true } = {}) {
  const out = [];
  for (const day of days || []) {
    for (const p of PRAYERS) {
      if (p.key === 'Gunes' && !countSunrise) continue;
      const at = instant(day.MiladiTarihKisa, day[p.key]);
      if (at != null) out.push({ key: p.key, name: p.name, dative: p.dative, time: normalizeTime(day[p.key]), at });
    }
  }
  out.sort((a, b) => a.at - b.at);
  return out;
}

/** Şimdiden sonraki ilk vakit (veya null). */
function nextEvent(timeline, now) {
  const ev = timeline.find((e) => e.at > now);
  return ev ? { ...ev, msLeft: ev.at - now } : null;
}

function todayRow(days, now) {
  const key = turkeyDate(now);
  return (days || []).find((d) => d.MiladiTarihKisa === key) || null;
}

/** Bugünden (dahil) itibaren elde kaç günlük veri var. */
function coverageDaysAhead(days, now) {
  const start = instant(turkeyDate(now), '00:00');
  return (days || []).filter((d) => instant(d.MiladiTarihKisa, '00:00') >= start).length;
}

/** Kalan süreyi dakikaya yukarı yuvarlayarak yazar: "1 sa 23 dk", "14 dk". */
function formatCountdown(ms) {
  const mins = Math.max(1, Math.ceil(ms / MIN));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h} sa ${m} dk` : `${m} dk`;
}

/** Menü çubuğu için kısa biçim: "1:23" veya "14 dk". */
function formatCompact(ms) {
  const mins = Math.max(1, Math.ceil(ms / MIN));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}:${pad(m)}` : `${m} dk`;
}

/**
 * Şu an bildirilmesi gereken olaylar. `seen` (Set) aynı bildirimin tekrarını önler;
 * uyku/uzun kesinti sonrası eski bildirimler yağmasın diye pencere dışındakiler atlanır.
 */
function dueNotifications(timeline, now, leads, seen, windowMs = 90 * 1000) {
  const uniq = [...new Set(leads)].filter((l) => Number.isFinite(l) && l >= 0);
  if (!uniq.length) return [];
  const maxLead = Math.max(...uniq) * MIN;
  const out = [];
  for (const ev of timeline) {
    if (ev.at < now - windowMs) continue;
    if (ev.at > now + maxLead + windowMs) break;
    for (const lead of uniq) {
      const fireAt = ev.at - lead * MIN;
      const id = `${ev.at}:${lead}`;
      if (now >= fireAt && now < fireAt + windowMs && !seen.has(id)) {
        seen.add(id);
        out.push({ ...ev, lead, id });
      }
    }
  }
  return out;
}

/** "İSTANBUL" -> "İstanbul" (Türkçe büyük/küçük harf kurallarıyla). */
function titleTr(s) {
  return String(s || '')
    .toLocaleLowerCase('tr-TR')
    .split(/(\s+|-|\/)/)
    .map((w) => (w ? w[0].toLocaleUpperCase('tr-TR') + w.slice(1) : w))
    .join('');
}

module.exports = {
  PRAYERS, instant, turkeyDate, normalizeTime, normalizeDays, buildTimeline, nextEvent,
  todayRow, coverageDaysAhead, formatCountdown, formatCompact, dueNotifications, titleTr,
};
