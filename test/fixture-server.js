'use strict';

// İnternetsiz deneme için sahte API: node test/fixture-server.js [port]
// Sonra: EZAN_API_BASE=http://127.0.0.1:8787 npm start
// Vakitler "şimdi"ye göre üretilir: sıradaki vakit birkaç dakika sonra gelir.
const http = require('http');
const T = require('../lib/times');

const pad = (n) => String(n).padStart(2, '0');
function hhmm(ms) {
  const d = new Date(ms + 3 * 3600 * 1000);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

function makeDays(now = Date.now()) {
  const days = [];
  for (let i = -1; i < 30; i++) {
    const base = now + i * 24 * 3600 * 1000;
    const offsets = [-300, -200, 3, 120, 240, 360]; // dakika cinsinden, bugün için
    const row = { MiladiTarihKisa: T.turkeyDate(base), MiladiTarihUzun: 'Deneme günü', HicriTarihUzun: 'Deneme hicri' };
    T.PRAYERS.forEach((p, k) => { row[p.key] = hhmm(now + offsets[k] * 60 * 1000); });
    days.push(row);
  }
  return days;
}

function createServer() {
  return http.createServer((req, res) => {
    const json = (o) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
    if (req.url === '/sehirler/2') return json([{ SehirAdi: 'ADANA', SehirID: '500' }, { SehirAdi: 'İSTANBUL', SehirID: '539' }]);
    if (req.url === '/ilceler/539') return json([{ IlceAdi: 'BAŞAKŞEHİR', IlceID: '17866' }, { IlceAdi: 'İSTANBUL', IlceID: '9541' }]);
    if (req.url === '/ilceler/500') return json([{ IlceAdi: 'SEYHAN', IlceID: '9001' }]);
    if (/^\/vakitler\/\d+$/.test(req.url)) return json(makeDays());
    res.statusCode = 404; res.end('yok');
  });
}

if (require.main === module) {
  const port = Number(process.argv[2]) || 8787;
  createServer().listen(port, '127.0.0.1', () => console.log('fixture: http://127.0.0.1:' + port));
}

module.exports = { createServer, makeDays };
