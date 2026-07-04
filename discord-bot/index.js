const { Client, GatewayIntentBits, Partials } = require('discord.js');
const config = require('./config.js');
const { loadSrcFiles } = require('./utils/loader.js');
require('./keepalive.js');

if (!config.token) {
    console.error('[FATAL] DISCORD_TOKEN is not set. Add it to your environment secrets.');
    process.exit(1);
}

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildVoiceStates,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.GuildMessageReactions,
        GatewayIntentBits.DirectMessages,
        GatewayIntentBits.MessageContent,
    ],
    partials: [
        Partials.User,
        Partials.Channel,
        Partials.GuildMember,
        Partials.Message,
        Partials.Reaction,
    ],
    presence: {
        status: 'online',
        activities: [{ name: '📖 القرآن الكريم', type: 4 }]
    }
});

process.on('unhandledRejection', (reason) => {
    console.error('[UnhandledRejection]', reason);
});
process.on('uncaughtException', (err) => {
    console.error('[UncaughtException]', err);
});

client.once('ready', () => {
    console.log(`[Bot] Logged in as ${client.user.tag}`);
    try {
        loadSrcFiles(client);
    } catch (err) {
        console.error('[Bot] Error loading source files:', err);
    }
});

client.login(config.token).catch(err => {
    console.error('[Bot] Login failed:', err.message);
    process.exit(1);
});
