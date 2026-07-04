const { request } = require('undici');
const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { createQuranDesignImage } = require('../utils/designpage.js');
const { createEmbed } = require('../utils/embedSystem.js');
const fs = require('fs');
const path = require('path');
const config = require('../config.js');

const audioCache = new Map();
const ayahDataFile = path.join(__dirname, '../ayahData.json');
let ayahData = {};

if (fs.existsSync(ayahDataFile)) {
  try {
    ayahData = JSON.parse(fs.readFileSync(ayahDataFile, 'utf-8'));
  } catch (e) {
    ayahData = {};
  }
}

function saveAyahData() {
  fs.writeFileSync(ayahDataFile, JSON.stringify(ayahData, null, 2));
}

function parseInterval(interval) {
  if (typeof interval === 'number') return interval;
  const match = interval.match(/^(\d+)([smhd])$/);
  if (!match) return 3600000;
  const value = parseInt(match[1]);
  const unit = match[2];
  switch (unit) {
    case 's': return value * 1000;
    case 'm': return value * 60 * 1000;
    case 'h': return value * 60 * 60 * 1000;
    case 'd': return value * 24 * 60 * 60 * 1000;
    default: return 3600000;
  }
}

async function getChannel(client, channelId) {
  let channel = client.channels.cache.get(channelId);
  if (!channel) {
    try {
      channel = await client.channels.fetch(channelId);
    } catch (err) {
      console.error('[Quran] Could not fetch channel:', channelId, err.message);
      return null;
    }
  }
  return channel;
}

async function getRandomAudioEdition() {
  try {
    const { body } = await request(
      'http://api.alquran.cloud/v1/edition?format=audio&language=ar&type=versebyverse',
      { maxRedirections: 5, headersTimeout: 8000, bodyTimeout: 8000 }
    );
    const response = await body.json();
    const editions = response.data;
    if (!editions || !editions.length) return 'ar.alafasy';
    return editions[Math.floor(Math.random() * editions.length)].identifier;
  } catch (err) {
    console.error('[Quran] Error fetching audio editions:', err.message);
    return 'ar.alafasy';
  }
}

async function getRandomPageAyahs(edition = 'quran-uthmani') {
  const page = Math.floor(Math.random() * 604) + 1;
  try {
    const { body } = await request(
      `http://api.alquran.cloud/v1/page/${page}/${edition}`,
      { maxRedirections: 5, headersTimeout: 8000, bodyTimeout: 8000 }
    );
    const response = await body.json();
    const data = response.data.ayahs;
    const randomAyah = data[Math.floor(Math.random() * data.length)];
    return {
      text: `${randomAyah.text} (${randomAyah.surah.name}:${randomAyah.numberInSurah})`,
      surah: randomAyah.surah.name,
      ayahNumber: randomAyah.number,
    };
  } catch (err) {
    console.error('[Quran] Error fetching Quran page:', err.message);
    return {
      text: 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ',
      surah: 'الفاتحة',
      ayahNumber: 1,
    };
  }
}

async function getAyahAudio(ayahNumber, edition) {
  const cacheKey = `${ayahNumber}_${edition}`;
  if (audioCache.has(cacheKey)) return audioCache.get(cacheKey);
  if (!edition) return null;

  try {
    const { body: metadataBody } = await request(
      `http://api.alquran.cloud/v1/ayah/${ayahNumber}/${edition}`,
      { maxRedirections: 5, headersTimeout: 8000, bodyTimeout: 8000 }
    );
    const metadata = await metadataBody.json();
    const audioUrl = metadata.data?.audio;
    if (!audioUrl) return null;

    const { body: audioBody } = await request(audioUrl, {
      maxRedirections: 5,
      headersTimeout: 15000,
      bodyTimeout: 30000,
    });

    const chunks = [];
    for await (const chunk of audioBody) chunks.push(chunk);
    const audioBuffer = Buffer.concat(chunks);

    const audio = { name: `ayah_${ayahNumber}.mp3`, data: audioBuffer };
    if (audioCache.size > 50) {
      const firstKey = audioCache.keys().next().value;
      audioCache.delete(firstKey);
    }
    audioCache.set(cacheKey, audio);
    return audio;
  } catch (err) {
    console.error('[Quran] Error fetching ayah audio:', err.message);
    return null;
  }
}

module.exports = async (client) => {
  async function sendAyah() {
    const channel = await getChannel(client, config.quranChannelId);
    if (!channel) return;

    try {
      const audioEdition = await getRandomAudioEdition();
      const { text, surah, ayahNumber } = await getRandomPageAyahs();
      const [{ attachment }, audioAttachment] = await Promise.all([
        createQuranDesignImage(text, 'القرآن', { speaker: surah }),
        getAyahAudio(ayahNumber, audioEdition),
      ]);

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`play_ayah_audio_${ayahNumber}`)
          .setLabel('🔊 استمع للآية')
          .setStyle(ButtonStyle.Secondary)
      );

      let msgOptions = { files: [attachment], components: [row] };

      if (config.useQuranEmbed) {
        const embed = createEmbed({
          image: `attachment://${attachment.name}`,
          guild: channel.guild,
          showAuthor: false,
          showFooter: false,
        });
        msgOptions.embeds = [embed];
      }

      const msg = await channel.send(msgOptions);

      ayahData[msg.id] = { ayahNumber, audioEdition };
      saveAyahData();
    } catch (err) {
      console.error('[Quran] Error sending ayah:', err.message);
    }
  }

  client.on('interactionCreate', async (interaction) => {
    if (!interaction.isButton()) return;
    if (!interaction.customId.startsWith('play_ayah_audio_')) return;

    try {
      await interaction.deferReply({ ephemeral: true });

      const msgId = interaction.message.id;
      const info = ayahData[msgId];

      if (!info) {
        return interaction.editReply({ content: 'لم يتم العثور على بيانات الآية. قد تكون الرسالة قديمة.' });
      }

      const audio = await getAyahAudio(info.ayahNumber, info.audioEdition);
      if (!audio) {
        return interaction.editReply({ content: 'لا يوجد صوت متاح لهذه الآية حالياً.' });
      }

      await interaction.editReply({
        content: `🎙️ الآية رقم ${info.ayahNumber}`,
        files: [{ attachment: audio.data, name: audio.name }],
      });
    } catch (err) {
      console.error('[Quran] Error in button interaction:', err.message);
      try {
        await interaction.editReply({ content: 'حدث خطأ أثناء تشغيل الصوت. يرجى المحاولة لاحقًا.' });
      } catch {}
    }
  });

  sendAyah();
  setInterval(sendAyah, parseInterval(config.quranInterval));
};
