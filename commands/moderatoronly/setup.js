const { SlashCommandBuilder, PermissionFlagsBits, ChannelType, GuildChannel } = require('discord.js');
require('dotenv').config();
const fs = require('node:fs');
const { sendPanel } = require('../../methods/channelInterface');

const FIELD_CATEGORYID_NAME = "CATEGORYID"
const FIELD_VOICECREATECHANNELID_NAME = "VOICECREATECHANNELID"
const FIELD_INTERFACECHANNELID_NAME = "INTERFACECHANNELID"

/* function  getValueFromField(fieldName, line)
 *
 * description: Gets the value assigned to a field.  Assumes one line in the format: <fieldName> = "<value>"
 *
 * parameters: string fieldName: name of the field to get
 *             string line: line to get the field from
 *
 * Returns: Null if the field cannot be found or the file otherwise does not match.  <value> if a match is found
 */
function getValueFromField(fieldName, line)
{
    re = RegExp('^' + fieldName + '\\s*=\\s*\"(.*)\"')
    matches = re.exec(line)

    if(matches == null)
    {
	return null // Group 1
    }
    else
    {
	return matches[1] // Group 1
    }
}

/* function  readSettingsFile()
 *
 * description: Reads settings.cfg into a structure of the form {category, voiceChannelId, interfaceChannelId}
 *
 * parameters: None
 *
 * Returns: A structure with the parameters category, voiceChannelId and interfaceChannelId
 */
function readSettingsFile(guildId)
{
    const settingsFile = { category: null, voiceChannelId: null, interfaceChannelId: null }

    try {
        const fileContents = fs.readFileSync(`./globalserversettings/setupsettings/${guildId}/settings.cfg`, 'utf8')
        for (const line of fileContents.split('\n'))
        {
            if(line.startsWith(FIELD_CATEGORYID_NAME))
                settingsFile.category = getValueFromField(FIELD_CATEGORYID_NAME, line)
            else if(line.startsWith(FIELD_VOICECREATECHANNELID_NAME))
                settingsFile.voiceChannelId = getValueFromField(FIELD_VOICECREATECHANNELID_NAME, line)
            else if(line.startsWith(FIELD_INTERFACECHANNELID_NAME))
                settingsFile.interfaceChannelId = getValueFromField(FIELD_INTERFACECHANNELID_NAME, line)
        }
    } catch (error) {
        console.log('Settings file not found yet, a new one will be created.');
    }

    return settingsFile
}

/* function  writeValueToField(fieldName, value)
 *
 * description: Writes a field name and value pair into the form: <fieldName> = "<value>"
 *
 * parameters: string fieldName: name of the field to write
 *             string value: Value to set
 *
 * Returns: <fieldName> = "" if the value is null or undefined, otherwise returns <fieldName> = "<value>"
 */
function writeValueToField(fieldName, value)
{
    fileData = `${fieldName} = `
    if(typeof value === 'undefined' || value === null)
    {
	fileData = fileData + '""\n'
    }
    else
    {
	fileData = fileData + `\"${value}\"\n`
    }

    return fileData
}

/* function  writeSettingsFile(settingsFile)
 *
 * description: Writes settings.cfg into a structure of the form {category, voiceChannelId, interfaceChannelId}
 *
 * parameters: structure settingsFile: the structure to write to disk
 *
 * Returns: void
 */
function writeSettingsFile(settings, guildID)
{
    let fileData = ""

    fileData = fileData + writeValueToField(FIELD_CATEGORYID_NAME, settings.category)
    fileData = fileData + writeValueToField(FIELD_VOICECREATECHANNELID_NAME, settings.voiceChannelId)
    fileData = fileData + writeValueToField(FIELD_INTERFACECHANNELID_NAME, settings.interfaceChannelId)

    fs.mkdirSync(`./globalserversettings/setupsettings/${guildID}`, { recursive: true })
    fs.writeFileSync(`./globalserversettings/setupsettings/${guildID}/settings.cfg`, fileData, 'utf8')
}

function createSettingsFile(guildId) {
  const directoryPath = `./globalserversettings/setupsettings/${guildId}`;
  const filePath = `${directoryPath}/settings.cfg`;
  const fileContents = `CATEGORYID = ""\nVOICECREATECHANNELID = ""\nINTERFACECHANNELID = ""`;

  try {
    fs.mkdirSync(directoryPath, { recursive: true });
    fs.writeFileSync(filePath, fileContents, 'utf8');
    console.log('Settings file created successfully');
  } catch (error) {
    console.error('Error creating settings file:', error);
  }
}

module.exports = {
  category: 'moderatoronly',
  data: new SlashCommandBuilder()
    .setName('setup')
    .setDescription('Setup the temp channel system.')
    .addChannelOption(option =>
      option
        .setName('category')
        .setDescription('The category to use (optional)')
        .addChannelTypes(ChannelType.GuildCategory)
        .setRequired(false))
    .addChannelOption(option =>
      option
        .setName('channel')
        .setDescription('The create voice channel to use (optional)')
        .addChannelTypes(ChannelType.GuildVoice)
        .setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),
  async execute(interaction) {
    const guild = interaction.guild;

    try {
      await interaction.deferReply({ ephemeral: true });

      if (!fs.existsSync(`./globalserversettings/setupsettings/${guild.id}/settings.cfg`)) {
        console.log("Settings file does not exist. Creating settings file.");
        createSettingsFile(guild.id);
      }

      const settings = readSettingsFile(guild.id);

      // 1) Category
      const categoryOption = interaction.options.getChannel('category');
      let category = categoryOption;
      if (!category && settings.category) {
        category = guild.channels.cache.get(settings.category)
          || await guild.channels.fetch(settings.category).catch(() => null);
      }
      if (!category || category.type !== ChannelType.GuildCategory) {
        category = await guild.channels.create({ name: 'TempVoice', type: ChannelType.GuildCategory });
        console.log('Category created with ID:', category.id);
      }

      // 2) Interface text channel (read-only for @everyone)
      let interfaceChannel = null;
      if (settings.interfaceChannelId) {
        interfaceChannel = guild.channels.cache.get(settings.interfaceChannelId)
          || await guild.channels.fetch(settings.interfaceChannelId).catch(() => null);
      }
      if (!interfaceChannel || interfaceChannel.type !== ChannelType.GuildText) {
        interfaceChannel = await guild.channels.create({
          name: '✨・interface',
          type: ChannelType.GuildText,
          parent: category.id,
        });
      } else if (interfaceChannel.parentId !== category.id) {
        await interfaceChannel.setParent(category, { lockPermissions: false });
      }

      // Nobody can write, but the bot can post the interface panel.
      await interfaceChannel.permissionOverwrites.edit(guild.roles.everyone, {
        ViewChannel: true,
        SendMessages: false,
        AddReactions: false,
        CreatePublicThreads: false,
        CreatePrivateThreads: false,
        SendMessagesInThreads: false,
      });
      await interfaceChannel.permissionOverwrites.edit(interaction.client.user, {
        ViewChannel: true,
        SendMessages: true,
        EmbedLinks: true,
        ReadMessageHistory: true,
        ManageMessages: true,
      });

      // 3) Creator voice channel
      const channelOption = interaction.options.getChannel('channel');
      let creatorChannel = channelOption;
      if (!creatorChannel && settings.voiceChannelId) {
        creatorChannel = guild.channels.cache.get(settings.voiceChannelId)
          || await guild.channels.fetch(settings.voiceChannelId).catch(() => null);
      }
      if (!creatorChannel || creatorChannel.type !== ChannelType.GuildVoice) {
        creatorChannel = await guild.channels.create({
          name: '➕ Creator Channel',
          type: ChannelType.GuildVoice,
          parent: category.id,
        });
        console.log('Creator channel created with ID:', creatorChannel.id);
      } else if (creatorChannel.parentId !== category.id) {
        await creatorChannel.setParent(category, { lockPermissions: false });
      }

      await creatorChannel.permissionOverwrites.edit(guild.roles.everyone, {
        ViewChannel: true,
        Connect: true,
      });

      // 4) Persist settings
      settings.category = category.id;
      settings.voiceChannelId = creatorChannel.id;
      settings.interfaceChannelId = interfaceChannel.id;
      writeSettingsFile(settings, guild.id);

      // 5) Post the interface panel
      await sendPanel(interfaceChannel, interaction.client);

      await interaction.editReply({
        content:
          `Kurulum tamamlandi.\n` +
          `Kategori: **${category.name}**\n` +
          `Arayuz kanali: ${interfaceChannel}\n` +
          `Olusturucu kanal: ${creatorChannel}\n\n` +
          `Arayuz kanali sadece okunabilir; panel butonlari oradan kullanilir.`,
      });
    } catch (error) {
      console.error('[setup] hata:', error);
      if (interaction.deferred || interaction.replied) {
        await interaction.editReply({ content: 'Kurulum sirasinda bir hata olustu.' }).catch(() => {});
      } else {
        await interaction.reply({ content: 'Kurulum sirasinda bir hata olustu.', ephemeral: true }).catch(() => {});
      }
    }
  },
};
