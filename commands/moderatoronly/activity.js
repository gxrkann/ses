const { SlashCommandBuilder } = require('discord.js');
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });
const activityStatus = require('../../methods/activityStatus');

const ownerId = process.env.OWNERID;

const TYPE_CHOICES = [
  { name: 'Oynuyor', value: 'oynuyor' },
  { name: 'Dinliyor', value: 'dinliyor' },
  { name: 'İzliyor', value: 'izliyor' },
  { name: 'Yarışıyor', value: 'yarisiyor' },
  { name: 'Yayında', value: 'yayinda' },
];

const STATUS_CHOICES = [
  { name: 'Çevrimiçi', value: 'online' },
  { name: 'Boşta', value: 'idle' },
  { name: 'Rahatsız Etmeyin', value: 'dnd' },
  { name: 'Görünmez', value: 'invisible' },
];

module.exports = {
  category: 'moderatoronly',
  // Bu komut sunucuya özel kaydedilir, böylece Discord'da anında görünür.
  notglobal: [],
  data: new SlashCommandBuilder()
    .setName('activity')
    .setDescription('Botun durumunu (Oynuyor/Dinliyor/İzliyor...) ayarlar.')
    .addSubcommand(subcommand =>
      subcommand
        .setName('ayarla')
        .setDescription('Botun durum metnini ve türünü ayarlar.')
        .addStringOption(option =>
          option
            .setName('tür')
            .setDescription('Durum türü (Oynuyor, Dinliyor, İzliyor...)')
            .setRequired(true)
            .addChoices(...TYPE_CHOICES))
        .addStringOption(option =>
          option
            .setName('metin')
            .setDescription('Görünecek metin (en fazla 128 karakter)')
            .setMaxLength(128)
            .setRequired(true))
        .addStringOption(option =>
          option
            .setName('durum')
            .setDescription('Çevrimiçi durumu (varsayılan: Çevrimiçi)')
            .setRequired(false)
            .addChoices(...STATUS_CHOICES))
        .addStringOption(option =>
          option
            .setName('yayın')
            .setDescription('Yalnızca "Yayında" türü için Twitch/YouTube bağlantısı')
            .setRequired(false)))
    .addSubcommand(subcommand =>
      subcommand
        .setName('kapat')
        .setDescription('Botun durum metnini kaldırır.'))
    .addSubcommand(subcommand =>
      subcommand
        .setName('durum')
        .setDescription('Ayarlı durumu gösterir.')),

  async execute(interaction) {
    if (!ownerId || interaction.user.id !== ownerId) {
      return interaction.reply({ content: 'Bu komutu yalnızca bot sahibi kullanabilir.', ephemeral: true });
    }

    const subcommand = interaction.options.getSubcommand();

    try {
      if (subcommand === 'ayarla') {
        const entry = activityStatus.setActivity(interaction.client, {
          type: interaction.options.getString('tür', true),
          text: interaction.options.getString('metin', true),
          status: interaction.options.getString('durum') || undefined,
          url: interaction.options.getString('yayın') || undefined,
        });

        return interaction.reply({
          content: `Durum güncellendi.\n${activityStatus.describe(entry)}`,
          ephemeral: true,
        });
      }

      if (subcommand === 'kapat') {
        activityStatus.clearActivity(interaction.client);
        return interaction.reply({ content: 'Botun durum metni kaldırıldı.', ephemeral: true });
      }

      const entry = activityStatus.load();
      return interaction.reply({
        content: entry ? activityStatus.describe(entry) : 'Ayarlanmış bir durum yok.',
        ephemeral: true,
      });
    } catch (error) {
      console.error('[activity] hata:', error);
      return interaction.reply({
        content: `İşlem başarısız: ${error.message}`,
        ephemeral: true,
      });
    }
  },
};
