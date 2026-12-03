const fs = require('node:fs');
const path = require('node:path');
const { ActivityType } = require('discord.js');

// Botun durumunun (oynuyor/dinliyor...) saklandığı dosya.
// Böylece bot yeniden başladığında aynı durum geri yüklenir.
const STATE_FILE = process.env.ACTIVITYFILE || './globalserversettings/activity.json';

const TYPES = {
  oynuyor: ActivityType.Playing,
  dinliyor: ActivityType.Listening,
  izliyor: ActivityType.Watching,
  yarisiyor: ActivityType.Competing,
  yayinda: ActivityType.Streaming,
};

const TYPE_LABELS = {
  oynuyor: 'Oynuyor',
  dinliyor: 'Dinliyor',
  izliyor: 'İzliyor',
  yarisiyor: 'Yarışıyor',
  yayinda: 'Yayında',
};

const STATUSES = ['online', 'idle', 'dnd', 'invisible'];

const STATUS_LABELS = {
  online: 'Çevrimiçi',
  idle: 'Boşta',
  dnd: 'Rahatsız Etmeyin',
  invisible: 'Görünmez',
};

const DEFAULT_STREAM_URL = 'https://www.twitch.tv/discord';

let cached = null;
let loaded = false;

function load() {
  if (loaded) return cached;
  loaded = true;
  cached = null;

  try {
    if (fs.existsSync(STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object' && typeof parsed.text === 'string') {
        cached = normalize(parsed);
      }
    }
  } catch (error) {
    console.error(`[Activity] Durum dosyası okunamadı (${STATE_FILE}):`, error.message);
  }

  return cached;
}

function save(entry) {
  try {
    fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
    fs.writeFileSync(STATE_FILE, JSON.stringify(entry, null, 2), 'utf8');
  } catch (error) {
    console.error(`[Activity] Durum dosyası yazılamadı (${STATE_FILE}):`, error.message);
  }
}

function normalize(entry) {
  const type = TYPES[entry.type] !== undefined ? entry.type : 'oynuyor';
  const status = STATUSES.includes(entry.status) ? entry.status : 'online';
  const text = String(entry.text || '').trim().slice(0, 128);
  const url = typeof entry.url === 'string' && entry.url.trim() ? entry.url.trim() : null;

  return { type, text, status, url };
}

function isValidStreamUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function buildActivities(entry) {
  if (!entry || !entry.text) return [];

  const activity = {
    name: entry.text,
    type: TYPES[entry.type] ?? ActivityType.Playing,
  };

  // Discord yalnızca "Yayında" türünde url kabul eder.
  if (activity.type === ActivityType.Streaming) {
    activity.url = entry.url && isValidStreamUrl(entry.url) ? entry.url : DEFAULT_STREAM_URL;
  }

  return [activity];
}

function apply(client, entry) {
  if (!client || !client.user) return false;
  const current = entry || load();

  client.user.setPresence({
    status: current ? current.status : 'online',
    activities: buildActivities(current),
  });

  return true;
}

function setActivity(client, { type, text, status, url }) {
  const cleanText = String(text || '').trim();
  if (!cleanText) throw new Error('Durum metni boş olamaz.');
  if (cleanText.length > 128) throw new Error('Durum metni en fazla 128 karakter olabilir.');
  // ActivityType.Playing 0 olduğu için "!TYPES[type]" yanlış sonuç verir.
  if (!Object.prototype.hasOwnProperty.call(TYPES, type)) throw new Error('Geçersiz durum türü.');
  if (status && !STATUSES.includes(status)) throw new Error('Geçersiz çevrimiçi durumu.');

  if (TYPES[type] === ActivityType.Streaming && url && !isValidStreamUrl(url)) {
    throw new Error('Yayın bağlantısı geçerli bir http(s) adresi olmalı.');
  }

  const entry = normalize({
    type,
    text: cleanText,
    status: status || (load() ? load().status : 'online'),
    url: url || null,
  });

  cached = entry;
  save(entry);
  apply(client, entry);
  return entry;
}

function clearActivity(client) {
  cached = null;

  try {
    if (fs.existsSync(STATE_FILE)) fs.unlinkSync(STATE_FILE);
  } catch (error) {
    console.error(`[Activity] Durum dosyası silinemedi (${STATE_FILE}):`, error.message);
  }

  if (client && client.user) {
    client.user.setPresence({ status: 'online', activities: [] });
  }
}

function describe(entry) {
  if (!entry) return 'Ayarlanmış bir durum yok.';
  const typeLabel = TYPE_LABELS[entry.type] || entry.type;
  const statusLabel = STATUS_LABELS[entry.status] || entry.status;
  return `**${typeLabel}:** ${entry.text}\n**Çevrimiçi durumu:** ${statusLabel}`;
}

function init(client) {
  const entry = load();
  if (!entry) return null;
  apply(client, entry);
  return entry;
}

module.exports = {
  STATE_FILE,
  TYPES,
  TYPE_LABELS,
  STATUSES,
  STATUS_LABELS,
  load,
  apply,
  setActivity,
  clearActivity,
  describe,
  init,
};
