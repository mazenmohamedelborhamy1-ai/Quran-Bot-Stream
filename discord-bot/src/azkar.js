const { createDesignImage } = require('../utils/design');
const { createEmbed } = require('../utils/embedSystem');
const azkar = require('azkar');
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
      console.error('[Azkar] Could not fetch channel:', channelId, err.message);
      return null;
    }
  }
  return channel;
}

module.exports = (client) => {
  async function sendZikr() {
    const channel = await getChannel(client, config.channelId);
    if (!channel) return;

    try {
      const zikrObj = azkar.random();
      const zikrText = zikrObj.zekr || 'سبحان الله';
      const zikrCategory = zikrObj.category || 'ذكر عام';

      const { attachment } = await createDesignImage(zikrText, `ذكر: ${zikrCategory}`);

      if (config.useEmbed) {
        const embed = createEmbed({
          image: `attachment://${attachment.name}`,
          timestamp: true,
          guild: channel.guild,
        });
        await channel.send({ embeds: [embed], files: [attachment] });
      } else {
        await channel.send({ files: [attachment] });
      }
    } catch (error) {
      console.error('[Azkar] Error sending Zikr:', error.message);
    }
  }

  sendZikr();
  setInterval(sendZikr, parseInterval(config.azkarInterval));
};
