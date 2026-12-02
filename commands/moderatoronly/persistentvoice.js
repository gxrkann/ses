const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
require('dotenv').config();
const persistentVoice = require('../../methods/persistentVoice');

module.exports = {
  category: 'moderatoronly',
  data: new SlashCommandBuilder()
    .setName('persistentvoice')
    .setDescription('Kalıcı ses bağlantısını yönetir.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addSubcommand(subcommand =>
      subcommand
        .setName('join')
        .setDescription('Botu belirtilen ses kanalına kalıcı olarak bağlar.')
        .addChannelOption(option =>
          option
            .setName('channel')
            .setDescription('Bağlanılacak ses kanalı.')
            .addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice)
            .setRequired(true)))
    .addSubcommand(subcommand =>
      subcommand
        .setName('leave')
        .setDescription('Kalıcı ses bağlantısını kapatır ve otomatik yeniden bağlanmayı durdurur.'))
    .addSubcommand(subcommand =>
      subcommand
        .setName('status')
        .setDescription('Kalıcı ses bağlantısının durumunu gösterir.')),
  async execute(interaction) {
    const guild = interaction.guild;
    const subcommand = interaction.options.getSubcommand();

    try {
      if (subcommand === 'join') {
        const channel = interaction.options.getChannel('channel');
        if (!channel || !channel.guild || channel.guild.id !== guild.id) {
          return interaction.reply({ content: 'Geçerli bir ses kanalı seçmelisin.', ephemeral: true });
        }

        await interaction.deferReply({ ephemeral: true });
        const result = await persistentVoice.join(guild, channel);

        if (result.ok) {
          return interaction.editReply({
            content: `Bot <#${channel.id}> kanalına kalıcı olarak bağlandı. Bağlantı koparsa otomatik geri bağlanacak.`,
          });
        }
        return interaction.editReply({
          content: `Bağlanılamadı: ${result.reason}. Ayrıntı için bot konsoluna bak.`,
        });
      }

      if (subcommand === 'leave') {
        persistentVoice.leave(guild.id);
        return interaction.reply({
          content: 'Kalıcı ses bağlantısı kapatıldı. Otomatik yeniden bağlanma devre dışı.',
          ephemeral: true,
        });
      }

      if (subcommand === 'status') {
        const current = persistentVoice.status(guild.id);
        const channelText = current.channelId ? `<#${current.channelId}>` : 'ayarlı değil';
        return interaction.reply({
          content: [
            '**Kalıcı Ses Durumu**',
            `Hedef kanal: ${channelText}`,
            `Özellik açık: ${current.enabled ? 'evet' : 'hayır'}`,
            `Bağlantı durumu: ${current.connectionState}`,
            `Yeniden bağlanma denemesi: ${current.attempts}`,
            `Yeniden bağlanma planlandı: ${current.retryScheduled ? 'evet' : 'hayır'}`,
            `Son hata: ${current.lastError || 'yok'}`,
          ].join('\n'),
          ephemeral: true,
        });
      }

      return interaction.reply({ content: 'Bilinmeyen alt komut.', ephemeral: true });
    } catch (error) {
      console.error('[persistentvoice] komut hatası:', error);
      const message = 'Komut çalıştırılırken bir hata oluştu.';
      if (interaction.deferred || interaction.replied) {
        return interaction.editReply({ content: message });
      }
      return interaction.reply({ content: message, ephemeral: true });
    }
  },
};
