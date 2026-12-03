# TempVoice

**This project is mostly complete, and nearly production-ready**

An open source upcoming implementation of a temp voice bot with user and admin commands. Should work on multiple servers.

### Acknowledgements
- Jacon500 - Some code optimizations and assistance with some features, and bug testing.
- ZMaster - Some function setup and assistance
- NickALafrance - Some function setup and assistance, and more.

### Prerequisites

- [Node.js](https://nodejs.org/) (v16.x or higher)
- [Discord Developer Portal](https://discord.com/developers/applications) account to create your bot
- [Discord.JS](https://discord.js.org/) (v14.x or higher)

### Setup 
This guide is for setting up the bot assuming you are hosting it yourself. If you are using someone else's copy of it, skip to Step 4. 

1. To setup run the following commands
```npm
npm install discord.js dotenv
```

2. Populate the categories in the .env file (Rename env.example to .env):
```env   
DISCORD_TOKEN=""
CLIENTID = ""
ADMINROLEID = ""
#SERVER ID IS REQUIRED FOR A SERVER TO DEPLOY GUILD COMMANDS TO.
SERVERID = ""
# Where we will store the global server settings file
SETTINGSFILE = "./globalserversettings/settings.json"
```

3. You will need to run `node deploy-commands`.

4. In the server, run the `/setup` command and follow its instructions.

### Persistent Voice Connection

The bot can stay connected to a voice channel permanently. It saves the target
channel to a JSON file, reconnects automatically with exponential backoff when
the connection drops, and rejoins the saved channel after a restart.

- `/persistentvoice join channel:<voice channel>` – Save the channel and connect.
- `/persistentvoice leave` – Disconnect and disable automatic reconnecting.
- `/persistentvoice status` – Show the current connection state.

The target channel is stored in `VOICESTATEFILE` (default
`./globalserversettings/voice-state.json`). You can also set `VOICECHANNELID`
in `.env` to define a default channel that is used on startup.

> Do not use the temporary "create" channel as the persistent target; otherwise
> the bot triggers the temporary-channel creation flow. Pick a dedicated channel.

### Interface Panel

Running `/setup` creates a category with:

- `#✨・interface` – a read-only text channel that holds the control panel.
- `➕ Creator Channel` – users join this voice channel to get their own temporary channel.

The interface panel has buttons for: name, limit, privacy, waiting room, chat,
trust/untrust, invite, kick, region, block/unblock, claim, transfer and delete.
All actions apply to the temporary voice channel the user is currently in.

#### Single panel message

The panel is never posted twice. Its message ID is stored per guild in
`PANELSTATEFILE` (default `./globalserversettings/panel-state.json`):

```json
{
  "guilds": {
    "<guild-id>": { "channelId": "<channel-id>", "messageId": "<message-id>" }
  }
}
```

On every `/setup`, restart or panel refresh the bot edits that stored message.
If the ID is missing it searches the channel history, keeps the newest panel
and deletes duplicates, then saves the ID. Only when no panel exists at all does
it send a single new message.

### Bot Activity (`/activity`)

Bot owner only. Changes the "Playing / Listening / Watching / Competing /
Streaming" line under the bot's name.

| Command | What it does |
| --- | --- |
| `/activity ayarla tür:<type> metin:<text> [durum] [yayın]` | Sets the activity. `tür`: Oynuyor, Dinliyor, İzliyor, Yarışıyor, Yayında. `durum`: online, idle, dnd, invisible. `yayın` is only used for the Yayında type. |
| `/activity kapat` | Removes the activity text. |
| `/activity durum` | Shows the currently saved activity. |

The activity is saved to `ACTIVITYFILE` (default
`./globalserversettings/activity.json`) and restored automatically when the bot
restarts:

```json
{
  "type": "oynuyor",
  "text": "Zaira Voice",
  "status": "online",
  "url": null
}
```


