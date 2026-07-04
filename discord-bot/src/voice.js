const {
  joinVoiceChannel,
  createAudioPlayer,
  createAudioResource,
  AudioPlayerStatus,
  VoiceConnectionStatus,
  entersState,
  StreamType,
} = require('@discordjs/voice');
const { request } = require('undici');
const config = require('../config.js');

const RECITERS = [
  'ar.alafasy',
  'ar.abdulbasitmurattal',
  'ar.abdullahbasfar',
  'ar.husary',
  'ar.minshawi',
  'ar.muhammadayyoub',
];

const SURAH_LENGTHS = [
  7,286,200,176,120,165,206,75,129,109,123,111,43,52,99,128,111,110,98,135,
  112,78,118,64,77,227,93,88,69,60,34,30,73,54,45,83,182,88,75,85,54,53,89,
  59,37,35,38,29,18,45,60,49,62,55,78,96,29,22,24,13,14,11,11,18,12,12,30,
  52,52,44,28,28,20,56,40,31,50,40,46,42,29,19,36,25,22,17,19,26,30,20,15,
  21,11,8,8,19,5,8,8,11,11,8,3,9,5,4,7,3,6,3,5,4,5,6
];

let currentConnection = null;
let currentPlayer = null;
let currentSurah = 1;
let currentAyah = 1;
let currentReciter = config.quranReciter || 'ar.alafasy';
let isPlaying = false;
let reconnectTimeout = null;
let botClient = null;

async function getAyahAudioUrl(surah, ayah, reciter) {
  try {
    const { body } = await request(
      `https://api.alquran.cloud/v1/ayah/${surah}:${ayah}/${reciter}`,
      { maxRedirections: 5, headersTimeout: 10000, bodyTimeout: 10000 }
    );
    const data = await body.json();
    return data?.data?.audio || null;
  } catch (err) {
    console.error(`[Voice] Error getting audio URL for ${surah}:${ayah}`, err.message);
    return null;
  }
}

async function streamAyah(surah, ayah, reciter) {
  const url = await getAyahAudioUrl(surah, ayah, reciter);
  if (!url) return null;

  try {
    const { body, statusCode } = await request(url, {
      maxRedirections: 5,
      headersTimeout: 15000,
      bodyTimeout: 60000,
    });
    if (statusCode !== 200) return null;

    return createAudioResource(body, {
      inputType: StreamType.Arbitrary,
      inlineVolume: false,
    });
  } catch (err) {
    console.error(`[Voice] Error streaming ayah ${surah}:${ayah}`, err.message);
    return null;
  }
}

function advanceAyah() {
  const totalAyahs = SURAH_LENGTHS[currentSurah - 1] || 7;
  currentAyah++;
  if (currentAyah > totalAyahs) {
    currentAyah = 1;
    currentSurah++;
    if (currentSurah > 114) {
      currentSurah = 1;
      currentReciter = RECITERS[Math.floor(Math.random() * RECITERS.length)];
      console.log(`[Voice] Completed full Quran. Next reciter: ${currentReciter}`);
    }
  }
}

async function playNextAyah() {
  if (!isPlaying || !currentPlayer) return;

  const resource = await streamAyah(currentSurah, currentAyah, currentReciter);
  if (!resource) {
    console.warn(`[Voice] Skipping ayah ${currentSurah}:${currentAyah} - no audio`);
    advanceAyah();
    setTimeout(playNextAyah, 2000);
    return;
  }

  console.log(`[Voice] ▶ Surah ${currentSurah}, Ayah ${currentAyah} (${currentReciter})`);
  advanceAyah();
  currentPlayer.play(resource);
}

async function connectToVoice(client) {
  const voiceChannelId = config.voiceChannelId;
  if (!voiceChannelId) return;

  let channel;
  try {
    channel = client.channels.cache.get(voiceChannelId) || await client.channels.fetch(voiceChannelId);
  } catch (err) {
    console.error('[Voice] Cannot fetch voice channel:', err.message);
    return;
  }

  if (!channel || !channel.isVoiceBased()) {
    console.error('[Voice] Invalid voice channel:', voiceChannelId);
    return;
  }

  try {
    if (currentConnection) {
      currentConnection.destroy();
      currentConnection = null;
    }

    const connection = joinVoiceChannel({
      channelId: channel.id,
      guildId: channel.guild.id,
      adapterCreator: channel.guild.voiceAdapterCreator,
      selfDeaf: false,
      selfMute: false,
    });

    currentConnection = connection;

    connection.on(VoiceConnectionStatus.Disconnected, async () => {
      console.warn('[Voice] Disconnected - attempting auto-reconnect...');
      try {
        await Promise.race([
          entersState(connection, VoiceConnectionStatus.Signalling, 5000),
          entersState(connection, VoiceConnectionStatus.Connecting, 5000),
        ]);
        console.log('[Voice] Reconnected successfully.');
      } catch {
        isPlaying = false;
        if (currentPlayer) currentPlayer.stop(true);
        connection.destroy();
        currentConnection = null;
        console.warn('[Voice] Reconnect failed, retrying in 15s...');
        if (reconnectTimeout) clearTimeout(reconnectTimeout);
        reconnectTimeout = setTimeout(() => connectToVoice(client), 15000);
      }
    });

    connection.on(VoiceConnectionStatus.Destroyed, () => {
      isPlaying = false;
      currentConnection = null;
    });

    connection.on('error', (err) => {
      console.error('[Voice] Connection error:', err.message);
    });

    await entersState(connection, VoiceConnectionStatus.Ready, 30000);
    console.log(`[Voice] Connected to: ${channel.name}`);

    const player = createAudioPlayer();
    currentPlayer = player;
    connection.subscribe(player);

    player.on(AudioPlayerStatus.Idle, () => {
      if (isPlaying) setTimeout(playNextAyah, 300);
    });

    player.on('error', (err) => {
      console.error('[Voice] Player error:', err.message);
      if (isPlaying) setTimeout(playNextAyah, 3000);
    });

    isPlaying = true;
    await playNextAyah();

  } catch (err) {
    console.error('[Voice] Failed to connect:', err.message);
    isPlaying = false;
    if (reconnectTimeout) clearTimeout(reconnectTimeout);
    reconnectTimeout = setTimeout(() => connectToVoice(client), 15000);
  }
}

module.exports = async (client) => {
  if (!config.voiceEnabled || !config.voiceChannelId) {
    console.log('[Voice] Disabled. To enable: set voiceEnabled=true and voiceChannelId in config.js');
    return;
  }

  botClient = client;

  client.once('clientReady', () => {
    console.log('[Voice] Starting Quran voice playback...');
    setTimeout(() => connectToVoice(client), 3000);
  });

  client.on('voiceStateUpdate', (oldState, newState) => {
    if (!currentConnection || !config.voiceChannelId) return;

    const channelId = config.voiceChannelId;
    const channel = client.channels.cache.get(channelId);
    if (!channel) return;

    const humanMembers = channel.members?.filter(m => !m.user.bot).size ?? 0;

    if (humanMembers === 0 && isPlaying) {
      console.log('[Voice] Channel empty - pausing playback.');
      isPlaying = false;
      if (currentPlayer) currentPlayer.stop(true);
    } else if (humanMembers > 0 && !isPlaying && currentConnection) {
      console.log('[Voice] Member joined - resuming playback.');
      isPlaying = true;
      playNextAyah();
    }
  });
};
