const { createQuranDesignImage } = require('../utils/designpage.js');
const { createEmbed } = require('../utils/embedSystem.js');
const { request } = require('undici');
const config = require('../config.js');

function parseInterval(interval) {
  if (typeof interval === 'number') return interval;
  const match = interval.match(/^(\d+)([smhd])$/);
  if (!match) return 60000;
  const value = parseInt(match[1]);
  const unit = match[2];
  switch (unit) {
    case 's': return value * 1000;
    case 'm': return value * 60 * 1000;
    case 'h': return value * 60 * 60 * 1000;
    case 'd': return value * 24 * 60 * 60 * 1000;
    default: return 60000;
  }
}

async function getChannel(client, channelId) {
  let channel = client.channels.cache.get(channelId);
  if (!channel) {
    try {
      channel = await client.channels.fetch(channelId);
    } catch (err) {
      console.error('[Page] Could not fetch channel:', channelId, err.message);
      return null;
    }
  }
  return channel;
}

async function getRandomPageAyahs() {
  const page = Math.floor(Math.random() * 604) + 1;
  try {
    const { body } = await request(`http://api.alquran.cloud/v1/page/${page}/quran-uthmani`, {
      maxRedirections: 5,
      headersTimeout: 10000,
      bodyTimeout: 10000,
    });
    const response = await body.json();
    const data = response.data.ayahs;
    const ayahsText = data.map(a => `${a.text} (${a.surah.name}:${a.numberInSurah})`).join(' ');
    return { text: ayahsText || 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ', surah: data[0]?.surah.name || 'Unknown' };
  } catch (error) {
    console.error('[Page] Error fetching Quran page:', error.message);
    return { text: 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ', surah: 'Unknown' };
  }
}

module.exports = (client) => {
  async function sendPage() {
    const channel = await getChannel(client, config.pageChannelId);
    if (!channel) return;

    try {
      const { text, surah } = await getRandomPageAyahs();
      const { attachment } = await createQuranDesignImage(text, 'القرآن', { speaker: surah });

      if (config.usepageEmbed) {
        const embed = createEmbed({
          image: `attachment://${attachment.name}`,
          guild: channel.guild,
          showAuthor: false,
          showFooter: false
        });
        await channel.send({ embeds: [embed], files: [attachment] });
      } else {
        await channel.send({ files: [attachment] });
      }
    } catch (error) {
      console.error('[Page] Error sending Quran page:', error.message);
    }
  }

  sendPage();
  setInterval(sendPage, parseInterval(config.pageInterval));
};
