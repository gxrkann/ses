const fs = require('node:fs');
const path = require('node:path');
const { ChannelType, PermissionFlagsBits } = require('discord.js');

// @discordjs/voice, ses kanalına bağlanmak için zorunludur.
// Eksikse botun tamamı düşmesin diye kontrollü yükleniyor.
let voice = null;
try {
    voice = require('@discordjs/voice');
} catch (error) {
    console.error('[Voice] @discordjs/voice yüklü değil. Çalıştırmadan önce `npm install` yapın.');
}

// Kalıcı hedeflerin tutulduğu JSON dosyası (token/ID kaynak kodda tutulmaz).
const STATE_FILE = process.env.VOICESTATEFILE || './globalserversettings/voice-state.json';

// Otomatik yeniden bağlanma (backoff) ayarları
const BASE_DELAY_MS = 2_000;
const MAX_DELAY_MS = 60_000;
const MAX_ATTEMPTS = 10;

let client = null;
let loaded = false;
let state = { guilds: {} };

const timers = new Map();               // guildId -> zamanlayıcı
const intentionalDestroy = new Set();   // kasıtlı kapatmaları yeniden bağlanmadan ayırır

function loadState() {
    if (loaded) return;
    loaded = true;
    try {
        if (fs.existsSync(STATE_FILE)) {
            const raw = fs.readFileSync(STATE_FILE, 'utf8');
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object' && parsed.guilds) {
                state = parsed;
            }
        }
    } catch (error) {
        console.error(`[Voice] Durum dosyası okunamadı (${STATE_FILE}):`, error.message);
    }
}

function saveState() {
    try {
        fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
        fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
    } catch (error) {
        console.error(`[Voice] Durum dosyası yazılamadı (${STATE_FILE}):`, error.message);
    }
}

function getEntry(guildId) {
    if (!state.guilds[guildId]) {
        state.guilds[guildId] = { channelId: null, enabled: false, attempts: 0, lastError: null };
    }
    return state.guilds[guildId];
}

function clearTimer(guildId) {
    const timer = timers.get(guildId);
    if (timer) {
        clearTimeout(timer);
        timers.delete(guildId);
    }
}

function isVoiceChannel(channel) {
    return Boolean(channel) && (channel.type === ChannelType.GuildVoice || channel.type === ChannelType.GuildStageVoice);
}

async function resolveVoiceChannel(guild, channelId) {
    let channel = guild.channels.cache.get(channelId);
    if (!channel) {
        channel = await guild.channels.fetch(channelId).catch(() => null);
    }
    return channel;
}

function botCanConnect(guild, channel) {
    const me = guild.members.me;
    if (!me) return false;
    const permissions = channel.permissionsFor(me);
    if (!permissions) return false;
    return permissions.has(PermissionFlagsBits.Connect) && permissions.has(PermissionFlagsBits.ViewChannel);
}

/**
 * Kalıcı olmayan (kanal yok, izin yok vb.) hatalarda otomatik denemeyi durdurur.
 */
function stopAuto(guildId, message) {
    const entry = getEntry(guildId);
    entry.lastError = message;
    clearTimer(guildId);
    saveState();
    console.error(`[Voice] ${guildId}: ${message}. Otomatik yeniden bağlanma durduruldu.`);
}

/**
 * Üstel geri çekilme (exponential backoff) ile yeniden bağlanma planlar.
 * Aynı sunucu için aynı anda tek zamanlayıcı çalışır.
 */
function scheduleReconnect(guildId, reason) {
    loadState();
    const entry = getEntry(guildId);
    if (!entry.enabled || !entry.channelId) return;
    if (timers.has(guildId)) return;
    if (!voice) {
        stopAuto(guildId, '@discordjs/voice yüklü değil');
        return;
    }
    if (entry.attempts >= MAX_ATTEMPTS) {
        stopAuto(guildId, `${MAX_ATTEMPTS} başarısız denemeden sonra bağlantı kurulamadı`);
        return;
    }

    entry.attempts += 1;
    const delay = Math.min(BASE_DELAY_MS * 2 ** (entry.attempts - 1), MAX_DELAY_MS) + Math.floor(Math.random() * 500);
    saveState();
    console.warn(`[Voice] ${guildId}: ${reason}. ${delay} ms sonra yeniden denenecek (${entry.attempts}/${MAX_ATTEMPTS}).`);

    const timer = setTimeout(() => {
        timers.delete(guildId);
        tryConnect(guildId, 'retry').catch(error => {
            console.error(`[Voice] ${guildId}: yeniden bağlanma hatası:`, error.message);
            scheduleReconnect(guildId, 'retry-failed');
        });
    }, delay);
    timers.set(guildId, timer);
}

/**
 * Kayıtlı ses kanalına bağlanmayı dener.
 * Geçici hatalarda backoff ile yeniden dener, kalıcı hatalarda durur.
 */
async function tryConnect(guildId, reason) {
    loadState();
    const entry = getEntry(guildId);
    if (!entry.enabled || !entry.channelId) return { ok: false, reason: 'disabled' };
    if (!voice) return { ok: false, reason: 'missing-voice-lib' };
    if (!client) return { ok: false, reason: 'client-not-ready' };

    let guild = client.guilds.cache.get(guildId);
    if (!guild) {
        guild = await client.guilds.fetch(guildId).catch(() => null);
    }
    if (!guild) {
        stopAuto(guildId, 'sunucu bulunamadı');
        return { ok: false, reason: 'guild-not-found' };
    }

    const channel = await resolveVoiceChannel(guild, entry.channelId);
    if (!channel) {
        stopAuto(guildId, `ses kanalı bulunamadı (${entry.channelId})`);
        return { ok: false, reason: 'channel-not-found' };
    }
    if (!isVoiceChannel(channel)) {
        stopAuto(guildId, 'hedef kanal bir ses kanalı değil');
        return { ok: false, reason: 'not-voice' };
    }
    if (!botCanConnect(guild, channel)) {
        stopAuto(guildId, 'kanala bağlanma izni yok');
        return { ok: false, reason: 'no-permission' };
    }

    // Aynı sunucudaki eski bağlantıyı kasıtlı olarak temizle.
    const existing = voice.getVoiceConnection(guildId);
    if (existing) {
        intentionalDestroy.add(guildId);
        existing.destroy();
    }

    console.log(`[Voice] ${guild.name} / #${channel.name} kanalına bağlanılıyor (${reason})...`);
    try {
        const connection = voice.joinVoiceChannel({
            channelId: channel.id,
            guildId: guild.id,
            adapterCreator: guild.voiceAdapterCreator,
            selfDeaf: true,
        });

        connection.on(voice.VoiceConnectionStatus.Ready, () => {
            entry.attempts = 0;
            entry.lastError = null;
            saveState();
            console.log(`[Voice] ${guild.name} / #${channel.name} kanalına bağlandı.`);
        });

        connection.on(voice.VoiceConnectionStatus.Disconnected, async () => {
            if (!entry.enabled || intentionalDestroy.has(guildId)) return;
            try {
                // Discord bazen kendi kendine yeniden bağlanır; önce bunu bekle.
                await Promise.race([
                    voice.entersState(connection, voice.VoiceConnectionStatus.Signalling, 5_000),
                    voice.entersState(connection, voice.VoiceConnectionStatus.Connecting, 5_000),
                ]);
                console.warn(`[Voice] ${guild.name}: bağlantı koptu, Discord yeniden bağlanıyor...`);
            } catch (error) {
                console.warn(`[Voice] ${guild.name}: ses bağlantısı kesildi:`, error.message);
                scheduleReconnect(guildId, 'bağlantı kesildi');
            }
        });

        connection.on(voice.VoiceConnectionStatus.Destroyed, () => {
            if (intentionalDestroy.has(guildId)) {
                intentionalDestroy.delete(guildId);
                return;
            }
            if (!entry.enabled) return;
            scheduleReconnect(guildId, 'bağlantı yok edildi');
        });

        connection.on('error', error => {
            console.error(`[Voice] ${guild.name}: ses bağlantı hatası:`, error.message);
        });

        return { ok: true, channel };
    } catch (error) {
        console.error(`[Voice] ${guild.name}: bağlanma başarısız:`, error.message);
        scheduleReconnect(guildId, 'bağlanma hatası');
        return { ok: false, reason: 'connect-error', error };
    }
}

/**
 * Bot hazır olduğunda çağrılır. Kayıtlı kanalları kontrol edip yeniden bağlanır.
 */
async function init(readyClient) {
    client = readyClient;
    loadState();

    // İsteğe bağlı: .env üzerinden varsayılan hedef kanal tanımlanabilir.
    const defaultGuild = process.env.SERVERID;
    const defaultChannel = process.env.VOICECHANNELID;
    if (defaultGuild && defaultChannel && !state.guilds[defaultGuild]) {
        const entry = getEntry(defaultGuild);
        entry.channelId = defaultChannel;
        entry.enabled = true;
        saveState();
        console.log(`[Voice] .env üzerinden varsayılan kanal ayarlandı: ${defaultChannel}`);
    }

    const targets = Object.entries(state.guilds).filter(([, entry]) => entry.enabled && entry.channelId);
    if (targets.length === 0) {
        console.log('[Voice] Kayıtlı kalıcı ses kanalı yok.');
        return;
    }

    for (const [guildId] of targets) {
        try {
            await tryConnect(guildId, 'startup');
        } catch (error) {
            console.error(`[Voice] ${guildId}: başlangıç bağlantısı hatası:`, error.message);
        }
    }
}

/**
 * Kanalı hedef olarak kaydeder ve bağlanır.
 */
async function join(guild, channel) {
    loadState();
    if (!voice) return { ok: false, reason: 'missing-voice-lib' };
    if (!isVoiceChannel(channel)) return { ok: false, reason: 'not-voice' };
    if (!botCanConnect(guild, channel)) return { ok: false, reason: 'no-permission' };

    clearTimer(guild.id);
    const entry = getEntry(guild.id);
    entry.channelId = channel.id;
    entry.enabled = true;
    entry.attempts = 0;
    entry.lastError = null;
    saveState();

    return tryConnect(guild.id, 'manual-join');
}

/**
 * Kalıcı bağlantıyı kapatır ve otomatik yeniden bağlanmayı durdurur.
 */
function leave(guildId, reason = 'manual-leave') {
    loadState();
    const entry = getEntry(guildId);
    entry.enabled = false;
    entry.attempts = 0;
    entry.lastError = reason;
    clearTimer(guildId);
    saveState();

    if (voice) {
        const connection = voice.getVoiceConnection(guildId);
        if (connection) {
            intentionalDestroy.add(guildId);
            connection.destroy();
        }
    }
    console.log(`[Voice] ${guildId}: kalıcı ses bağlantısı kapatıldı (${reason}).`);
    return { ok: true };
}

function handleChannelDelete(channel) {
    loadState();
    const guildId = channel.guild ? channel.guild.id : null;
    if (!guildId) return;
    const entry = state.guilds[guildId];
    if (entry && entry.channelId === channel.id) {
        leave(guildId, 'channel-deleted');
    }
}

function handleGuildDelete(guild) {
    loadState();
    const entry = state.guilds[guild.id];
    if (!entry) return;

    clearTimer(guild.id);
    if (voice) {
        const connection = voice.getVoiceConnection(guild.id);
        if (connection) {
            intentionalDestroy.add(guild.id);
            connection.destroy();
        }
    }
    console.log(`[Voice] ${guild.name}: bot sunucudan ayrıldı/atıldı, ses bağlantısı kapatıldı.`);
}

function status(guildId) {
    loadState();
    const entry = state.guilds[guildId] || null;
    let connectionState = 'yok';
    if (voice) {
        const connection = voice.getVoiceConnection(guildId);
        if (connection) connectionState = connection.state.status;
    }
    return {
        enabled: entry ? entry.enabled : false,
        channelId: entry ? entry.channelId : null,
        attempts: entry ? entry.attempts : 0,
        lastError: entry ? entry.lastError : null,
        connectionState,
        retryScheduled: timers.has(guildId),
    };
}

module.exports = {
    init,
    join,
    leave,
    status,
    handleChannelDelete,
    handleGuildDelete,
    STATE_FILE,
};
