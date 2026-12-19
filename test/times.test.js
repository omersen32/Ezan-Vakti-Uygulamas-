'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../lib/times');

// Gerçek API'den doğrulanan alan adları ve değerler (14-15 Aralık 2026, İstanbul).
const raw = [
  { MiladiTarihKisa: '14.12.2026', MiladiTarihUzun: '14 Aralık 2026 Pazartesi', HicriTarihUzun: '5 Recep 1448 Pazartesi',
    Imsak: '06:42', Gunes: '08:14', Ogle: '13:04', Ikindi: '15:22', Aksam: '17:43', Yatsi: '19:10', Fazla: 'x' },
  { MiladiTarihKisa: '15.12.2026', MiladiTarihUzun: '15 Aralık 2026 Salı', HicriTarihUzun: '6 Recep 1448 Salı',
    Imsak: '06:42', Gunes: '08:15', Ogle: '13:04', Ikindi: '15:23', Aksam: '17:43', Yatsi: '19:10' },
  { MiladiTarihKisa: 'bozuk', Imsak: '06:42' },
  { MiladiTarihKisa: '16.12.2026', Imsak: '', Gunes: '08:15', Ogle: '13:04', Ikindi: '15:23', Aksam: '17:43', Yatsi: '19:10' },
];

// Türkiye saatiyle (UTC+3) bir an -> epoch ms
const tr = (date, hhmm) => T.instant(date, hhmm);

test('normalizeDays bozuk kayıtları atar ve fazla alanları siler', () => {
  const days = T.normalizeDays(raw);
  assert.equal(days.length, 2);
  assert.equal(days[0].Fazla, undefined);
  assert.equal(days[0].Ikindi, '15:22');
  assert.throws(() => T.normalizeDays({}), /Beklenmeyen/);
});

test('instant: bilgisayar saat diliminden bağımsız, +03:00 sabit', () => {
  assert.equal(tr('14.12.2026', '15:22'), Date.parse('2026-12-14T15:22:00+03:00'));
  assert.equal(tr('14.12.2026', '6:42'), Date.parse('2026-12-14T06:42:00+03:00'));
  assert.equal(tr('14.12.2026', '25:00'), null);
  assert.equal(tr('2026-12-14', '10:00'), null);
});

test('turkeyDate: UTC gece yarısını Türkiye gününe çevirir', () => {
  assert.equal(T.turkeyDate(Date.parse('2026-12-14T21:30:00Z')), '15.12.2026');
  assert.equal(T.turkeyDate(Date.parse('2026-12-14T20:59:00Z')), '14.12.2026');
});

test('nextEvent: gün içinde sıradaki vakti bulur', () => {
  const tl = T.buildTimeline(T.normalizeDays(raw));
  const now = tr('14.12.2026', '14:00');
  const n = T.nextEvent(tl, now);
  assert.equal(n.key, 'Ikindi');
  assert.equal(n.time, '15:22');
  assert.equal(n.msLeft, 82 * 60 * 1000);
  assert.equal(T.formatCountdown(n.msLeft), '1 sa 22 dk');
  assert.equal(T.formatCompact(n.msLeft), '1:22');
});

test('nextEvent: tam vakitte bir sonrakine geçer; yatsıdan sonra ertesi gün imsak', () => {
  const tl = T.buildTimeline(T.normalizeDays(raw));
  assert.equal(T.nextEvent(tl, tr('14.12.2026', '15:22')).key, 'Aksam');
  const n = T.nextEvent(tl, tr('14.12.2026', '23:00'));
  assert.equal(n.key, 'Imsak');
  assert.equal(T.turkeyDate(n.at), '15.12.2026');
});

test('veri bittiğinde nextEvent null döner', () => {
  const tl = T.buildTimeline(T.normalizeDays(raw));
  assert.equal(T.nextEvent(tl, tr('15.12.2026', '20:00')), null);
});

test("Güneş'i saymama seçeneği", () => {
  const tl = T.buildTimeline(T.normalizeDays(raw), { countSunrise: false });
  assert.equal(T.nextEvent(tl, tr('14.12.2026', '07:00')).key, 'Ogle');
});

test('formatCountdown dakikaya yukarı yuvarlar, asla 0 dk yazmaz', () => {
  assert.equal(T.formatCountdown(30 * 1000), '1 dk');
  assert.equal(T.formatCountdown(60 * 1000), '1 dk');
  assert.equal(T.formatCountdown(61 * 1000), '2 dk');
  assert.equal(T.formatCountdown(3600 * 1000), '1 sa 0 dk');
});

test('todayRow ve coverageDaysAhead', () => {
  const days = T.normalizeDays(raw);
  assert.equal(T.todayRow(days, tr('15.12.2026', '12:00')).Ikindi, '15:23');
  assert.equal(T.todayRow(days, tr('20.12.2026', '12:00')), null);
  assert.equal(T.coverageDaysAhead(days, tr('14.12.2026', '12:00')), 2);
  assert.equal(T.coverageDaysAhead(days, tr('15.12.2026', '12:00')), 1);
  assert.equal(T.coverageDaysAhead(days, tr('16.12.2026', '12:00')), 0);
});

test('dueNotifications: vaktinde ve önceden bir kez bildirir, eski olayları atlar', () => {
  const tl = T.buildTimeline(T.normalizeDays(raw));
  const seen = new Set();
  const at = tr('14.12.2026', '15:22');

  assert.equal(T.dueNotifications(tl, at - 16 * 60e3, [0, 15], seen).length, 0);
  const early = T.dueNotifications(tl, at - 15 * 60e3 + 1000, [0, 15], seen);
  assert.deepEqual(early.map((e) => [e.key, e.lead]), [['Ikindi', 15]]);
  assert.equal(T.dueNotifications(tl, at - 15 * 60e3 + 2000, [0, 15], seen).length, 0); // tekrar yok

  const exact = T.dueNotifications(tl, at + 500, [0, 15], seen);
  assert.deepEqual(exact.map((e) => [e.key, e.lead]), [['Ikindi', 0]]);

  // Bilgisayar uykudan 10 dk sonra uyandı: eski bildirim yağmaz.
  assert.equal(T.dueNotifications(tl, tr('14.12.2026', '17:43') + 10 * 60e3, [0], new Set()).length, 0);
});

test('titleTr Türkçe büyük/küçük harfi doğru çevirir', () => {
  assert.equal(T.titleTr('İSTANBUL'), 'İstanbul');
  assert.equal(T.titleTr('AFYONKARAHİSAR'), 'Afyonkarahisar');
  assert.equal(T.titleTr('IĞDIR'), 'Iğdır');
  assert.equal(T.titleTr('KAHRAMANMARAŞ'), 'Kahramanmaraş');
});
