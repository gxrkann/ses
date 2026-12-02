const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  UserSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChannelType,
  PermissionFlagsBits,
} = require('discord.js');
const fs = require('node:fs');
const path = require('node:path');
const { channelOwners } = require('./channelowner');
const { togglePrivate } = require('./private');
const { waitingRoom } = require('./waitingRoom');

const PANEL_TITLE = 'Zaira Voice';
const LEGACY_PANEL_TITLE = 'TempVoice Interface';

// Panel mesaj ID'si burada saklanır. Böylece her açılışta yeni mesaj atılmaz.
const PANEL_STATE_FILE = process.env.PANELSTATEFILE || './globalserversettings/panel-state.json';

const REGIONS = [
  { name: 'Otomatik', value: 'auto' },
  { name: 'Brezilya', value: 'brazil' },
  { name: 'Hong Kong', value: 'hongkong' },
  { name: 'Hindistan', value: 'india' },
  { name: 'Japonya', value: 'japan' },
  { name: 'Rotterdam', value: 'rotterdam' },
  { name: 'Rusya', value: 'russia' },
  { name: 'Singapur', value: 'singapore' },
  { name: 'Güney Afrika', value: 'south-africa' },
  { name: 'Sidney', value: 'sydney' },
  { name: 'ABD Merkez', value: 'us-central' },
  { name: 'ABD Doğu', value: 'us-east' },
  { name: 'ABD Güney', value: 'us-south' },
  { name: 'ABD Batı', value: 'us-west' },
];

let panelState = null;

function loadPanelState() {
  if (panelState) return panelState;
  panelState = { guilds: {} };
  try {
    if (fs.existsSync(PANEL_STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(PANEL_STATE_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object' && parsed.guilds) panelState = parsed;
    }
  } catch (error) {
    console.error(`[Interface] Panel durum dosyasi okunamadi (${PANEL_STATE_FILE}):`, error.message);
  }
  return panelState;
}

function savePanelState() {
  try {
    fs.mkdirSync(path.dirname(PANEL_STATE_FILE), { recursive: true });
    fs.writeFileSync(PANEL_STATE_FILE, JSON.stringify(panelState, null, 2), 'utf8');
  } catch (error) {
    console.error(`[Interface] Panel durum dosyasi yazilamadi (${PANEL_STATE_FILE}):`, error.message);
  }
}

function getStoredPanel(guildId) {
  const state = loadPanelState();
  return state.guilds[guildId] || null;
}

function setStoredPanel(guildId, channelId, messageId) {
  const state = loadPanelState();
  state.guilds[guildId] = { channelId, messageId };
  savePanelState();
}

function button(customId, emoji) {
  return new ButtonBuilder()
    .setCustomId(customId)
    .setEmoji(emoji)
    .setStyle(ButtonStyle.Secondary);
}

function buildPanel() {
  const embed = new EmbedBuilder()
    .setTitle(PANEL_TITLE)
    .setDescription(
      'Geçici ses kanalını buradaki butonlarla kolayca yönetebilirsin.\n' +
      'Daha fazla ayar için `/voice` komutlarını kullanabilirsin.\n\n' +
      '`İsim` `Limit` `Gizlilik` `Bekleme Odası` `Sohbet`\n' +
      '`Güvenilir` `Güven Kaldır` `Davet Et` `At` `Bölge`\n' +
      '`Engelle` `Engel Kaldır` `Sahiplen` `Devret` `Sil`\n\n' +
      'İşlem yapmak için aşağıdaki butonlara bas.'
    )
    .setColor('#2b2d31');

  const row1 = new ActionRowBuilder().addComponents(
    button('tv:name', '✏️'),
    button('tv:limit', '👥'),
    button('tv:privacy', '🔒'),
    button('tv:waitingroom', '⏳'),
    button('tv:chat', '💬'),
  );

  const row2 = new ActionRowBuilder().addComponents(
    button('tv:trust', '✅'),
    button('tv:untrust', '❌'),
    button('tv:invite', '📨'),
    button('tv:kick', '👢'),
    button('tv:region', '🌐'),
  );

  const row3 = new ActionRowBuilder().addComponents(
    button('tv:block', '⛔'),
    button('tv:unblock', '♻️'),
    button('tv:claim', '👑'),
    button('tv:transfer', '🔁'),
    button('tv:delete', '🗑️'),
  );

  return { embeds: [embed], components: [row1, row2, row3] };
}

function isPanelMessage(message) {
  return message.embeds.some(embed =>
    embed.title === PANEL_TITLE || embed.title === LEGACY_PANEL_TITLE
  );
}

/**
 * Panel mesajını tekilleştirir.
 * 1) Kayıtlı mesaj ID'si varsa onu düzenler.
 * 2) Yoksa kanal geçmişinde botun panel mesajını arar, bulursa düzenler ve fazlaları siler.
 * 3) Hiç yoksa yalnızca 1 yeni mesaj gönderir ve ID'sini kaydeder.
 */
async function sendPanel(channel, client) {
  if (!channel || !channel.isTextBased() || !channel.messages) return null;
  const guildId = channel.guild.id;
  const payload = buildPanel();

  const stored = getStoredPanel(guildId);
  if (stored && stored.channelId === channel.id && stored.messageId) {
    const existing = await channel.messages.fetch(stored.messageId).catch(() => null);
    if (existing && existing.author.id === client.user.id && isPanelMessage(existing)) {
      await existing.edit(payload);
      return existing;
    }
  }

  const messages = await channel.messages.fetch({ limit: 100 }).catch(() => null);
  if (messages) {
    const panels = [...messages.values()]
      .filter(message => message.author.id === client.user.id && isPanelMessage(message))
      .sort((a, b) => b.createdTimestamp - a.createdTimestamp);

    if (panels.length > 0) {
      const keep = panels[0];
      await keep.edit(payload);
      for (const duplicate of panels.slice(1)) {
        await duplicate.delete().catch(() => {});
      }
      setStoredPanel(guildId, channel.id, keep.id);
      return keep;
    }
  }

  const sent = await channel.send(payload);
  setStoredPanel(guildId, channel.id, sent.id);
  return sent;
}

/**
 * Bot açıldığında kayıtlı arayüz kanallarındaki paneli düzenler.
 * Yeni mesaj göndermez; mesaj yoksa yalnızca bir tane oluşturur.
 */
async function ensurePanels(client) {
  for (const guild of client.guilds.cache.values()) {
    try {
      const settings = readSettingsFile(guild.id);
      if (!settings.interfaceChannelId) continue;

      let channel = guild.channels.cache.get(settings.interfaceChannelId);
      if (!channel) {
        channel = await guild.channels.fetch(settings.interfaceChannelId).catch(() => null);
      }
      if (!channel || !channel.isTextBased()) continue;

      await sendPanel(channel, client);
    } catch (error) {
      console.error(`[Interface] ${guild.id} paneli guncellenemedi:`, error.message);
    }
  }
}

function readSettingsFile(guildId) {
  const settings = { category: null, voiceChannelId: null, interfaceChannelId: null };
  try {
    const contents = fs.readFileSync(`./globalserversettings/setupsettings/${guildId}/settings.cfg`, 'utf8');
    for (const line of contents.split('\n')) {
      const match = line.match(/^\s*([A-Z]+)\s*=\s*"(.*)"/);
      if (!match) continue;
      if (match[1] === 'CATEGORYID') settings.category = match[2];
      if (match[1] === 'VOICECREATECHANNELID') settings.voiceChannelId = match[2];
      if (match[1] === 'INTERFACECHANNELID') settings.interfaceChannelId = match[2];
    }
  } catch (error) {
    console.error('[Interface] settings.cfg okunamadi:', error.message);
  }
  return settings;
}

function getOwnedChannel(interaction) {
  const member = interaction.member;
  const channel = member && member.voice ? member.voice.channel : null;
  if (!channel) return { error: 'Önce bir ses kanalına girmelisin.' };
  if (!channelOwners.has(channel.id)) return { error: 'Geçici bir kanalda olmalısın.' };
  if (channelOwners.get(channel.id) !== member.id) return { error: 'Bu kanalın sahibi değilsin.' };
  return { channel, member };
}

function errorReply(interaction, content) {
  return interaction.reply({ content, ephemeral: true });
}

async function handleButton(interaction) {
  if (!interaction.customId.startsWith('tv:')) return;
  const action = interaction.customId.slice(3);

  if (action === 'name') {
    const modal = new ModalBuilder()
      .setCustomId('tvmodal:name')
      .setTitle('Kanal adını değiştir')
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('value')
            .setLabel('Yeni kanal adı')
            .setStyle(TextInputStyle.Short)
            .setMaxLength(100)
            .setRequired(true)
        )
      );
    return interaction.showModal(modal);
  }

  if (action === 'limit') {
    const modal = new ModalBuilder()
      .setCustomId('tvmodal:limit')
      .setTitle('Kullanıcı limiti')
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('value')
            .setLabel('Limit (0-99, 0 = sınırsız)')
            .setStyle(TextInputStyle.Short)
            .setMaxLength(2)
            .setRequired(true)
        )
      );
    return interaction.showModal(modal);
  }

  if (action === 'region') {
    const menu = new StringSelectMenuBuilder()
      .setCustomId('tvsel:region')
      .setPlaceholder('Ses bölgesi seç')
      .addOptions(REGIONS.map(region =>
        new StringSelectMenuOptionBuilder().setLabel(region.name).setValue(region.value)
      ));
    return interaction.reply({
      content: 'Ses bölgesi seç:',
      components: [new ActionRowBuilder().addComponents(menu)],
      ephemeral: true,
    });
  }

  if (['trust', 'untrust', 'invite', 'kick', 'block', 'unblock', 'transfer'].includes(action)) {
    const menu = new UserSelectMenuBuilder()
      .setCustomId(`tvsel:${action}`)
      .setPlaceholder('Kullanıcı seç')
      .setMinValues(1)
      .setMaxValues(1);
    return interaction.reply({
      content: 'Lütfen bir kullanıcı seç:',
      components: [new ActionRowBuilder().addComponents(menu)],
      ephemeral: true,
    });
  }

  if (action === 'claim') {
    const member = interaction.member;
    const channel = member && member.voice ? member.voice.channel : null;
    if (!channel || !channelOwners.has(channel.id)) {
      return errorReply(interaction, 'Geçici bir ses kanalında olmalısın.');
    }
    const ownerId = channelOwners.get(channel.id);
    if (ownerId === member.id) {
      return errorReply(interaction, 'Bu kanal zaten senin.');
    }
    if (channel.members.has(ownerId)) {
      return errorReply(interaction, 'Kanal sahibi hâlâ kanalda.');
    }
    channelOwners.set(channel.id, member.id);
    await channel.permissionOverwrites.edit(member, {
      Connect: true, ViewChannel: true, Speak: true, ManageChannels: true,
    });
    return errorReply(interaction, 'Kanal sahipliği sana geçti.');
  }

  const owned = getOwnedChannel(interaction);
  if (owned.error) return errorReply(interaction, owned.error);
  const { channel, member } = owned;

  if (action === 'privacy') {
    if (togglePrivate.get(channel.id) === 1) {
      await channel.permissionOverwrites.delete(interaction.guild.roles.everyone);
      await channel.permissionOverwrites.edit(member, { ViewChannel: true });
      togglePrivate.set(channel.id, 0);
      return errorReply(interaction, 'Kanal herkese açık hâle getirildi.');
    }
    await channel.permissionOverwrites.edit(interaction.guild.roles.everyone, { Connect: false, ViewChannel: false });
    await channel.permissionOverwrites.edit(member, { Connect: true, ViewChannel: true });
    togglePrivate.set(channel.id, 1);
    return errorReply(interaction, 'Kanal gizli hâle getirildi.');
  }

  if (action === 'waitingroom') {
    if (waitingRoom.has(channel.id)) {
      const waitingRoomId = waitingRoom.get(channel.id);
      const room = interaction.guild.channels.cache.get(waitingRoomId)
        || await interaction.guild.channels.fetch(waitingRoomId).catch(() => null);
      if (room) await room.delete().catch(() => {});
      waitingRoom.delete(channel.id);
      await channel.permissionOverwrites.delete(interaction.guild.roles.everyone);
      await channel.permissionOverwrites.edit(member, { ViewChannel: true });
      return errorReply(interaction, 'Bekleme odası kaldırıldı.');
    }

    const settings = readSettingsFile(interaction.guild.id);
    const room = await interaction.guild.channels.create({
      name: `${member.user.username} Bekleme Odası`,
      type: ChannelType.GuildVoice,
      parent: settings.category || channel.parentId || null,
      position: Math.max(0, (channel.rawPosition || 0) - 1),
    });
    waitingRoom.set(channel.id, room.id);
    await channel.permissionOverwrites.edit(interaction.guild.roles.everyone, { Connect: false });
    await channel.permissionOverwrites.edit(member, { Connect: true });
    await channel.permissionOverwrites.edit(interaction.client.user, { Connect: true, ViewChannel: true });
    return errorReply(interaction, 'Bekleme odası oluşturuldu.');
  }

  if (action === 'chat') {
    const overwrite = channel.permissionOverwrites.cache.get(interaction.guild.roles.everyone.id);
    const denied = overwrite ? overwrite.deny.has(PermissionFlagsBits.SendMessages) : false;
    await channel.permissionOverwrites.edit(interaction.guild.roles.everyone, {
      SendMessages: denied ? null : false,
    });
    return errorReply(interaction, denied ? 'Kanal sohbeti açıldı.' : 'Kanal sohbeti kapatıldı.');
  }

  if (action === 'delete') {
    await channel.delete().catch(() => {});
    channelOwners.delete(channel.id);
    togglePrivate.delete(channel.id);
    waitingRoom.delete(channel.id);
    return errorReply(interaction, 'Kanal silindi.');
  }
}

async function handleSelect(interaction) {
  if (!interaction.customId.startsWith('tvsel:')) return;
  const action = interaction.customId.slice(6);

  if (action === 'region') {
    const owned = getOwnedChannel(interaction);
    if (owned.error) return interaction.update({ content: owned.error, components: [] });
    const value = interaction.values[0];
    await owned.channel.setRTCRegion(value === 'auto' ? null : value).catch(() => {});
    return interaction.update({
      content: value === 'auto' ? 'Bölge otomatik yapıldı.' : `Bölge ayarlandı: ${value}`,
      components: [],
    });
  }

  const owned = getOwnedChannel(interaction);
  if (owned.error) return interaction.update({ content: owned.error, components: [] });

  const { channel } = owned;
  const targetId = interaction.values[0];
  const target = await interaction.guild.members.fetch(targetId).catch(() => null);
  if (!target) return interaction.update({ content: 'Kullanıcı bulunamadı.', components: [] });
  if (target.id === interaction.user.id) return interaction.update({ content: 'Kendini seçmemelisin.', components: [] });
  if (target.id === interaction.client.user.id) return interaction.update({ content: 'Beni seçmemelisin.', components: [] });

  if (action === 'trust') {
    await channel.permissionOverwrites.edit(target, { Connect: true, ViewChannel: true, Speak: true });
    if (target.voice.channel && waitingRoom.get(channel.id) === target.voice.channel.id) {
      await target.voice.setChannel(channel).catch(() => {});
    }
    return interaction.update({ content: `${target} kanal için güvenilir olarak işaretlendi.`, components: [] });
  }

  if (action === 'untrust') {
    await channel.permissionOverwrites.delete(target);
    return interaction.update({ content: `${target} için güven kaldırıldı.`, components: [] });
  }

  if (action === 'invite') {
    await channel.permissionOverwrites.edit(target, { Connect: true, ViewChannel: true, Speak: true });
    const invite = await channel.createInvite({ maxAge: 3600, maxUses: 1, unique: true }).catch(() => null);
    if (invite) {
      await target.send(`**${interaction.guild.name}** sunucusunda bir ses kanalına davet edildin: ${invite.url}`).catch(() => {});
      return interaction.update({ content: `${target} davet edildi.`, components: [] });
    }
    return interaction.update({ content: `${target} kanala eklendi (davet oluşturulamadı).`, components: [] });
  }

  if (action === 'kick') {
    if (!target.voice.channel || target.voice.channel.id !== channel.id) {
      return interaction.update({ content: `${target} kanalda değil.`, components: [] });
    }
    await target.voice.disconnect().catch(() => {});
    return interaction.update({ content: `${target} kanaldan atıldı.`, components: [] });
  }

  if (action === 'block') {
    await channel.permissionOverwrites.edit(target, { Connect: false, ViewChannel: false });
    if (target.voice.channel && target.voice.channel.id === channel.id) {
      await target.voice.disconnect().catch(() => {});
    }
    return interaction.update({ content: `${target} kanaldan engellendi.`, components: [] });
  }

  if (action === 'unblock') {
    await channel.permissionOverwrites.delete(target);
    return interaction.update({ content: `${target} için engel kaldırıldı.`, components: [] });
  }

  if (action === 'transfer') {
    if (!target.voice.channel || target.voice.channel.id !== channel.id) {
      return interaction.update({ content: `${target} kanalda değil.`, components: [] });
    }
    channelOwners.set(channel.id, target.id);
    await channel.permissionOverwrites.edit(target, {
      Connect: true, ViewChannel: true, Speak: true, ManageChannels: true,
    });
    return interaction.update({ content: `Kanal sahipliği ${target} kullanıcısına devredildi.`, components: [] });
  }
}

async function handleModal(interaction) {
  if (!interaction.customId.startsWith('tvmodal:')) return;
  const action = interaction.customId.slice(8);

  const owned = getOwnedChannel(interaction);
  if (owned.error) return errorReply(interaction, owned.error);

  const value = interaction.fields.getTextInputValue('value').trim();

  if (action === 'name') {
    if (!value) return errorReply(interaction, 'Kanal adı boş olamaz.');
    await owned.channel.setName(value.slice(0, 100));
    return errorReply(interaction, `Kanal adı "${value.slice(0, 100)}" olarak değiştirildi.`);
  }

  if (action === 'limit') {
    const limit = Number.parseInt(value, 10);
    if (!Number.isInteger(limit) || limit < 0 || limit > 99) {
      return errorReply(interaction, 'Limit 0 ile 99 arasında olmalı.');
    }
    await owned.channel.setUserLimit(limit);
    return errorReply(interaction, limit === 0 ? 'Limit kaldırıldı (sınırsız).' : `Limit ${limit} olarak ayarlandı.`);
  }
}

async function handleInteraction(interaction) {
  try {
    if (interaction.isButton()) return await handleButton(interaction);
    if (interaction.isUserSelectMenu() || interaction.isStringSelectMenu()) return await handleSelect(interaction);
    if (interaction.isModalSubmit()) return await handleModal(interaction);
  } catch (error) {
    console.error('[Interface] İşlem hatası:', error);
    if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
      await interaction.reply({ content: 'Bir hata oluştu.', ephemeral: true }).catch(() => {});
    }
  }
}

module.exports = {
  buildPanel,
  sendPanel,
  ensurePanels,
  handleInteraction,
  PANEL_TITLE,
  PANEL_STATE_FILE,
};
