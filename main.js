'use strict';

const path = require('path');
const { app, Tray, Menu, Notification, BrowserWindow, ipcMain, nativeImage, powerMonitor, net } = require('electron');
const T = require('./lib/times');
const { createApi } = require('./lib/api');
const { Store } = require('./lib/store');

const DEBUG = !!process.env.EZAN_DEBUG;
const log = (...a) => { if (DEBUG) console.log('[ezan]', ...a); };

const DEFAULTS = { location: null, notify: true, leadMinutes: 0, countSunrise: true };
const LEAD_CHOICES = [0, 5, 10, 15, 30];

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  start();
}

function start() {
  let store, api, tray, pickerWin;
  let settings = { ...DEFAULTS };
  let days = [];
  const status = { offline: false, loading: false, fetchedAt: null };
  let nextFetchAt = 0;
  let menuDirty = true;
  let lastMenuKey = '';
  let lastTitle = null;
  let lastTooltip = null;
  const seen = new Set();

  app.setAppUserModelId('com.ezanvakti.tray');
  if (process.platform === 'darwin') app.dock?.hide();
  // Pencereler kapanınca uygulama arka planda (tray'de) çalışmaya devam eder.
  app.on('window-all-closed', () => {});

  app.whenReady().then(() => {
    store = new Store(app.getPath('userData'));
    api = createApi({ fetchImpl: (url, opts) => net.fetch(url, opts) });
    settings = { ...DEFAULTS, ...(store.read('settings', {}) || {}) };

    createTray();
    registerIpc();

    if (settings.location) {
      loadCachedDays();
    } else {
      openPicker();
    }

    setInterval(tick, 1000);
    tick();

    powerMonitor.on('resume', () => { nextFetchAt = 0; menuDirty = true; setTimeout(tick, 2000); });
  });

  app.on('second-instance', () => { if (!settings.location) openPicker(); else tray?.popUpContextMenu(); });

  // ---------------------------------------------------------------- ayarlar
  function saveSettings() {
    store.write('settings', settings);
    menuDirty = true;
  }

  function locationLabel() {
    const l = settings.location;
    if (!l) return 'Konum seçilmedi';
    return l.districtName && l.districtName !== l.cityName ? `${l.cityName} / ${l.districtName}` : l.cityName;
  }

  // ------------------------------------------------------------ veri çekme
  function loadCachedDays() {
    const cached = store.read(`times-${settings.location.districtId}`, null);
    days = cached && Array.isArray(cached.days) ? cached.days : [];
    status.fetchedAt = cached?.fetchedAt || null;
    nextFetchAt = 0; // hemen güncellemeyi dene
    menuDirty = true;
  }

  async function refreshTimes() {
    const loc = settings.location;
    if (!loc || status.loading) return;
    const id = loc.districtId;
    status.loading = true;
    try {
      const fresh = T.normalizeDays(await api.fetchTimes(id));
      if (!fresh.length) throw new Error('Boş yanıt');
      if (settings.location?.districtId !== id) return; // bu arada konum değişti
      days = fresh;
      status.fetchedAt = Date.now();
      status.offline = false;
      store.write(`times-${id}`, { fetchedAt: status.fetchedAt, days });
      nextFetchAt = Date.now() + 6 * 3600 * 1000;
      log('vakitler güncellendi', id, days.length, 'gün');
    } catch (err) {
      console.error('Vakitler alınamadı:', err.message);
      status.offline = true;
      // Elde yeterli veri varsa seyrek, yoksa sık dene.
      const retryMin = T.coverageDaysAhead(days, Date.now()) >= 3 ? 30 : 5;
      nextFetchAt = Date.now() + retryMin * 60 * 1000;
    } finally {
      status.loading = false;
      menuDirty = true;
    }
  }

  async function cachedList(name, fetcher, mapper) {
    const hit = store.read(name, null);
    if (hit && Array.isArray(hit) && hit.length) return hit;
    const list = mapper(await fetcher());
    if (!list.length) throw new Error('Boş liste');
    store.write(name, list);
    return list;
  }

  // ----------------------------------------------------------------- tray
  function trayImage() {
    const dir = path.join(__dirname, 'assets');
    if (process.platform === 'darwin') {
      const img = nativeImage.createFromPath(path.join(dir, 'trayTemplate.png'));
      img.setTemplateImage(true);
      return img;
    }
    return nativeImage.createFromPath(path.join(dir, 'tray.png'));
  }

  function createTray() {
    tray = new Tray(trayImage());
    tray.setToolTip('Ezan Vakti');
    if (process.platform === 'win32') {
      tray.on('click', () => tray.popUpContextMenu());
    }
  }

  function notify(title, body) {
    if (!Notification.isSupported()) return;
    new Notification({ title, body }).show();
  }

  function tick() {
    const now = Date.now();
    if (settings.location && now >= nextFetchAt && !status.loading) refreshTimes();

    const timeline = T.buildTimeline(days, { countSunrise: settings.countSunrise });
    const next = T.nextEvent(timeline, now);

    // Başlık / ipucu metinleri
    let header;
    if (!settings.location) header = 'Konum seçilmedi';
    else if (!next) header = status.loading ? 'Vakitler yükleniyor…' : 'Vakit bilgisi yok';
    else header = `${next.dative} ${T.formatCountdown(next.msLeft)} kaldı (${next.time})`;

    const title = next ? `${next.name} ${T.formatCompact(next.msLeft)}` : '';
    const tooltip = `${header}${settings.location ? ' — ' + locationLabel() : ''}`;
    if (process.platform === 'darwin' && title !== lastTitle) {
      tray.setTitle(title);
      lastTitle = title;
    }
    if (tooltip !== lastTooltip) {
      tray.setToolTip(tooltip);
      lastTooltip = tooltip;
    }

    // Menü yalnızca içeriği değişince (dakikada bir) yeniden kurulur.
    const key = [header, T.turkeyDate(now), status.offline, status.loading, status.fetchedAt, menuDirty].join('|');
    if (menuDirty || key !== lastMenuKey) {
      tray.setContextMenu(buildMenu(now, next, header));
      lastMenuKey = key;
      menuDirty = false;
      log('menü:', header);
    }

    // Bildirimler
    if (settings.notify && days.length) {
      const leads = [0];
      if (settings.leadMinutes > 0) leads.push(settings.leadMinutes);
      for (const ev of T.dueNotifications(timeline, now, leads, seen)) {
        if (ev.lead === 0) notify(`${ev.name} vakti girdi`, `${ev.time} • ${locationLabel()}`);
        else notify(`${ev.name} vaktine ${ev.lead} dk kaldı`, `${ev.time} • ${locationLabel()}`);
        log('bildirim', ev.id);
      }
      if (seen.size > 500) seen.clear();
    }
  }

  function buildMenu(now, next, header) {
    const row = T.todayRow(days, now);
    const nextIsToday = next && T.turkeyDate(next.at) === T.turkeyDate(now);
    const bump = () => { menuDirty = true; };

    const items = [{ label: header, click: bump }, { type: 'separator' }];

    if (row) {
      for (const p of T.PRAYERS) {
        items.push({
          label: `${p.name}   ${row[p.key]}`,
          type: 'checkbox',
          checked: !!(nextIsToday && next.key === p.key),
          click: bump,
        });
      }
      items.push({ type: 'separator' });
      if (row.MiladiTarihUzun) items.push({ label: row.MiladiTarihUzun, enabled: false });
      if (row.HicriTarihUzun) items.push({ label: row.HicriTarihUzun, enabled: false });
      items.push({ type: 'separator' });
    }

    items.push({ label: `Konum: ${locationLabel()}…`, click: openPicker });

    const settingsMenu = [
      { label: 'Vakit girince bildir', type: 'checkbox', checked: settings.notify, click: (i) => { settings.notify = i.checked; saveSettings(); } },
      {
        label: 'Önceden hatırlat',
        submenu: LEAD_CHOICES.map((m) => ({
          label: m === 0 ? 'Kapalı' : `${m} dakika önce`,
          type: 'radio',
          checked: settings.leadMinutes === m,
          click: () => { settings.leadMinutes = m; saveSettings(); },
        })),
      },
      { label: "Güneş'i de say", type: 'checkbox', checked: settings.countSunrise, click: (i) => { settings.countSunrise = i.checked; saveSettings(); } },
    ];
    if (app.isPackaged && process.platform !== 'linux') {
      settingsMenu.push({
        label: 'Bilgisayar açılınca başlat',
        type: 'checkbox',
        checked: app.getLoginItemSettings().openAtLogin,
        click: (i) => { app.setLoginItemSettings({ openAtLogin: i.checked }); bump(); },
      });
    }
    items.push({ label: 'Ayarlar', submenu: settingsMenu });

    items.push({ label: 'Vakitleri yenile', enabled: !!settings.location && !status.loading, click: () => { nextFetchAt = 0; } });
    if (settings.location) {
      const when = status.fetchedAt ? new Date(status.fetchedAt).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : null;
      const info = status.offline
        ? 'Çevrimdışı — kayıtlı vakitler gösteriliyor'
        : when ? `Son güncelleme: ${when}` : 'Güncelleniyor…';
      items.push({ label: info, enabled: false });
    }

    items.push({ type: 'separator' }, { label: 'Çık', role: 'quit' });
    return Menu.buildFromTemplate(items);
  }

  // ------------------------------------------------------- konum seçici
  function openPicker() {
    if (pickerWin && !pickerWin.isDestroyed()) {
      pickerWin.show();
      pickerWin.focus();
      return;
    }
    pickerWin = new BrowserWindow({
      width: 380,
      height: 270,
      title: 'Konum Seç',
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      autoHideMenuBar: true,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
      },
    });
    pickerWin.removeMenu();
    pickerWin.loadFile(path.join(__dirname, 'renderer', 'picker.html'));
    pickerWin.once('ready-to-show', () => { pickerWin.show(); app.focus({ steal: true }); });
    pickerWin.on('closed', () => { pickerWin = null; });
  }

  function registerIpc() {
    const fromPicker = (e) => pickerWin && !pickerWin.isDestroyed() && e.sender === pickerWin.webContents;
    const guard = (fn) => async (e, ...args) => {
      if (!fromPicker(e)) throw new Error('İzinsiz istek');
      return fn(...args);
    };

    ipcMain.handle('cities', guard(() => cachedList('cities', () => api.fetchCities(), (raw) =>
      (Array.isArray(raw) ? raw : []).map((c) => ({ id: String(c.SehirID), name: T.titleTr(c.SehirAdi) }))
        .filter((c) => /^\d+$/.test(c.id)).sort((a, b) => a.name.localeCompare(b.name, 'tr')))));

    ipcMain.handle('districts', guard((cityId) => {
      if (!/^\d+$/.test(String(cityId))) throw new Error('Geçersiz şehir');
      return cachedList(`districts-${cityId}`, () => api.fetchDistricts(cityId), (raw) =>
        (Array.isArray(raw) ? raw : []).map((d) => ({ id: String(d.IlceID), name: T.titleTr(d.IlceAdi) }))
          .filter((d) => /^\d+$/.test(d.id)).sort((a, b) => a.name.localeCompare(b.name, 'tr')));
    }));

    ipcMain.handle('getLocation', guard(() => settings.location));

    ipcMain.handle('setLocation', guard((loc) => {
      const ok = loc && /^\d+$/.test(String(loc.cityId)) && /^\d+$/.test(String(loc.districtId))
        && typeof loc.cityName === 'string' && typeof loc.districtName === 'string'
        && loc.cityName.length < 100 && loc.districtName.length < 100;
      if (!ok) throw new Error('Geçersiz konum');
      settings.location = {
        cityId: String(loc.cityId), cityName: loc.cityName,
        districtId: String(loc.districtId), districtName: loc.districtName,
      };
      saveSettings();
      days = [];
      seen.clear();
      loadCachedDays();
      tick();
      setTimeout(() => { if (pickerWin && !pickerWin.isDestroyed()) pickerWin.close(); }, 150);
      return true;
    }));

    ipcMain.on('closePicker', (e) => { if (fromPicker(e)) pickerWin.close(); });
  }
}
