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
const { channelOwners } = require('./channelowner');
const { togglePrivate } = require('./private');
const { waitingRoom } = require('./waitingRoom');

const PANEL_TITLE = 'TempVoice Interface';

const REGIONS = [
  { name: 'Automatic', value: 'auto' },
  { name: 'Brazil', value: 'brazil' },
  { name: 'Hong Kong', value: 'hongkong' },
  { name: 'India', value: 'india' },
  { name: 'Japan', value: 'japan' },
  { name: 'Rotterdam', value: 'rotterdam' },
  { name: 'Russia', value: 'russia' },
  { name: 'Singapore', value: 'singapore' },
  { name: 'South Africa', value: 'south-africa' },
  { name: 'Sydney', value: 'sydney' },
  { name: 'US Central', value: 'us-central' },
  { name: 'US East', value: 'us-east' },
  { name: 'US South', value: 'us-south' },
  { name: 'US West', value: 'us-west' },
];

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
      '**This interface can be used to manage temporary voice channels.**\n' +
      'More options are available with `/voice` commands.\n\n' +
      '`NAME` `LIMIT` `PRIVACY` `WAITING ROOM` `CHAT`\n' +
      '`TRUST` `UNTRUST` `INVITE` `KICK` `REGION`\n' +
      '`BLOCK` `UNBLOCK` `CLAIM` `TRANSFER` `DELETE`\n\n' +
      'Press the buttons below to use the interface'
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

async function sendPanel(channel, client) {
  const payload = buildPanel();

  try {
    const messages = await channel.messages.fetch({ limit: 25 });
    const existing = messages.find(message =>
      message.author.id === client.user.id &&
      message.embeds.some(embed => embed.title === PANEL_TITLE)
    );
    if (existing) {
      await existing.edit(payload);
      return existing;
    }
  } catch (error) {
    console.warn('[Interface] Mevcut panel aranamadi:', error.message);
  }

  return channel.send(payload);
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
  if (!channel) return { error: 'Once bir ses kanalina girmelisin.' };
  if (!channelOwners.has(channel.id)) return { error: 'Gecici bir kanalda olmalisin.' };
  if (channelOwners.get(channel.id) !== member.id) return { error: 'Bu kanalin sahibi degilsin.' };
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
      .setTitle('Kanal adini degistir')
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('value')
            .setLabel('Yeni kanal adi')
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
      .setTitle('Kullanici limiti')
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('value')
            .setLabel('Limit (0-99, 0 = sinirsiz)')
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
      .setPlaceholder('Ses bolgesi sec')
      .addOptions(REGIONS.map(region =>
        new StringSelectMenuOptionBuilder().setLabel(region.name).setValue(region.value)
      ));
    return interaction.reply({
      content: 'Ses bolgesi sec:',
      components: [new ActionRowBuilder().addComponents(menu)],
      ephemeral: true,
    });
  }

  if (['trust', 'untrust', 'invite', 'kick', 'block', 'unblock', 'transfer'].includes(action)) {
    const menu = new UserSelectMenuBuilder()
      .setCustomId(`tvsel:${action}`)
      .setPlaceholder('Kullanici sec')
      .setMinValues(1)
      .setMaxValues(1);
    return interaction.reply({
      content: `Islem icin kullanici sec (${action}):`,
      components: [new ActionRowBuilder().addComponents(menu)],
      ephemeral: true,
    });
  }

  if (action === 'claim') {
    const member = interaction.member;
    const channel = member && member.voice ? member.voice.channel : null;
    if (!channel || !channelOwners.has(channel.id)) {
      return errorReply(interaction, 'Gecici bir ses kanalinda olmalisin.');
    }
    const ownerId = channelOwners.get(channel.id);
    if (ownerId === member.id) {
      return errorReply(interaction, 'Bu kanal zaten senin.');
    }
    if (channel.members.has(ownerId)) {
      return errorReply(interaction, 'Kanal sahibi hala kanalda.');
    }
    channelOwners.set(channel.id, member.id);
    await channel.permissionOverwrites.edit(member, {
      Connect: true, ViewChannel: true, Speak: true, ManageChannels: true,
    });
    return errorReply(interaction, 'Kanal sahipligi sana gecti.');
  }

  const owned = getOwnedChannel(interaction);
  if (owned.error) return errorReply(interaction, owned.error);
  const { channel, member } = owned;

  if (action === 'privacy') {
    if (togglePrivate.get(channel.id) === 1) {
      await channel.permissionOverwrites.delete(interaction.guild.roles.everyone);
      await channel.permissionOverwrites.edit(member, { ViewChannel: true });
      togglePrivate.set(channel.id, 0);
      return errorReply(interaction, 'Kanal herkese acik hale getirildi.');
    }
    await channel.permissionOverwrites.edit(interaction.guild.roles.everyone, { Connect: false, ViewChannel: false });
    await channel.permissionOverwrites.edit(member, { Connect: true, ViewChannel: true });
    togglePrivate.set(channel.id, 1);
    return errorReply(interaction, 'Kanal gizli hale getirildi.');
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
      return errorReply(interaction, 'Bekleme odasi kaldirildi.');
    }

    const settings = readSettingsFile(interaction.guild.id);
    const room = await interaction.guild.channels.create({
      name: `${member.user.username}'s Waiting Room`,
      type: ChannelType.GuildVoice,
      parent: settings.category || channel.parentId || null,
      position: Math.max(0, (channel.rawPosition || 0) - 1),
    });
    waitingRoom.set(channel.id, room.id);
    await channel.permissionOverwrites.edit(interaction.guild.roles.everyone, { Connect: false });
    await channel.permissionOverwrites.edit(member, { Connect: true });
    await channel.permissionOverwrites.edit(interaction.client.user, { Connect: true, ViewChannel: true });
    return errorReply(interaction, 'Bekleme odasi olusturuldu.');
  }

  if (action === 'chat') {
    const overwrite = channel.permissionOverwrites.cache.get(interaction.guild.roles.everyone.id);
    const denied = overwrite ? overwrite.deny.has(PermissionFlagsBits.SendMessages) : false;
    await channel.permissionOverwrites.edit(interaction.guild.roles.everyone, {
      SendMessages: denied ? null : false,
    });
    return errorReply(interaction, denied ? 'Kanal sohbeti acildi.' : 'Kanal sohbeti kapatildi.');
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
      content: value === 'auto' ? 'Bolge otomatik yapildi.' : `Bolge ayarlandi: ${value}`,
      components: [],
    });
  }

  const owned = getOwnedChannel(interaction);
  if (owned.error) return interaction.update({ content: owned.error, components: [] });

  const { channel, member } = owned;
  const targetId = interaction.values[0];
  const target = await interaction.guild.members.fetch(targetId).catch(() => null);
  if (!target) return interaction.update({ content: 'Kullanici bulunamadi.', components: [] });
  if (target.id === interaction.user.id) return interaction.update({ content: 'Kendini secmemelisin.', components: [] });
  if (target.id === interaction.client.user.id) return interaction.update({ content: 'Beni secmemelisin.', components: [] });

  if (action === 'trust') {
    await channel.permissionOverwrites.edit(target, { Connect: true, ViewChannel: true, Speak: true });
    if (target.voice.channel && waitingRoom.get(channel.id) === target.voice.channel.id) {
      await target.voice.setChannel(channel).catch(() => {});
    }
    return interaction.update({ content: `${target} kanala guvenildi.`, components: [] });
  }

  if (action === 'untrust') {
    await channel.permissionOverwrites.delete(target);
    return interaction.update({ content: `${target} icin guven kaldirildi.`, components: [] });
  }

  if (action === 'invite') {
    await channel.permissionOverwrites.edit(target, { Connect: true, ViewChannel: true, Speak: true });
    const invite = await channel.createInvite({ maxAge: 3600, maxUses: 1, unique: true }).catch(() => null);
    if (invite) {
      await target.send(`**${interaction.guild.name}** sunucusunda bir ses kanalina davet edildin: ${invite.url}`).catch(() => {});
      return interaction.update({ content: `${target} davet edildi.`, components: [] });
    }
    return interaction.update({ content: `${target} kanala eklendi (davet olusturulamadi).`, components: [] });
  }

  if (action === 'kick') {
    if (!target.voice.channel || target.voice.channel.id !== channel.id) {
      return interaction.update({ content: `${target} kanalda degil.`, components: [] });
    }
    await target.voice.disconnect().catch(() => {});
    return interaction.update({ content: `${target} kanaldan atildi.`, components: [] });
  }

  if (action === 'block') {
    await channel.permissionOverwrites.edit(target, { Connect: false, ViewChannel: false });
    if (target.voice.channel && target.voice.channel.id === channel.id) {
      await target.voice.disconnect().catch(() => {});
    }
    return interaction.update({ content: `${target} kanaldan yasaklandi.`, components: [] });
  }

  if (action === 'unblock') {
    await channel.permissionOverwrites.delete(target);
    return interaction.update({ content: `${target} icin yasak kaldirildi.`, components: [] });
  }

  if (action === 'transfer') {
    if (!target.voice.channel || target.voice.channel.id !== channel.id) {
      return interaction.update({ content: `${target} kanalda degil.`, components: [] });
    }
    channelOwners.set(channel.id, target.id);
    await channel.permissionOverwrites.edit(target, {
      Connect: true, ViewChannel: true, Speak: true, ManageChannels: true,
    });
    return interaction.update({ content: `Kanal sahipligi ${target} kullanicisina devredildi.`, components: [] });
  }
}

async function handleModal(interaction) {
  if (!interaction.customId.startsWith('tvmodal:')) return;
  const action = interaction.customId.slice(8);

  const owned = getOwnedChannel(interaction);
  if (owned.error) return errorReply(interaction, owned.error);

  const value = interaction.fields.getTextInputValue('value').trim();

  if (action === 'name') {
    if (!value) return errorReply(interaction, 'Kanal adi bos olamaz.');
    await owned.channel.setName(value.slice(0, 100));
    return errorReply(interaction, `Kanal adi "${value.slice(0, 100)}" olarak degistirildi.`);
  }

  if (action === 'limit') {
    const limit = Number.parseInt(value, 10);
    if (!Number.isInteger(limit) || limit < 0 || limit > 99) {
      return errorReply(interaction, 'Limit 0 ile 99 arasinda olmali.');
    }
    await owned.channel.setUserLimit(limit);
    return errorReply(interaction, limit === 0 ? 'Limit kaldirildi (sinirsiz).' : `Limit ${limit} olarak ayarlandi.`);
  }
}

async function handleInteraction(interaction) {
  try {
    if (interaction.isButton()) return await handleButton(interaction);
    if (interaction.isUserSelectMenu() || interaction.isStringSelectMenu()) return await handleSelect(interaction);
    if (interaction.isModalSubmit()) return await handleModal(interaction);
  } catch (error) {
    console.error('[Interface] Islem hatasi:', error);
    if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
      await interaction.reply({ content: 'Bir hata olustu.', ephemeral: true }).catch(() => {});
    }
  }
}

module.exports = {
  buildPanel,
  sendPanel,
  handleInteraction,
  PANEL_TITLE,
};
