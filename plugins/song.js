const yts = require('yt-search');
const { getYouTubeMP3 } = require('../lib/downloaders/youtube');

function safeFileName(value) {
  return String(value || 'BELTAH-MD Audio')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
    .trim()
    .slice(0, 90) || 'BELTAH-MD Audio';
}

module.exports = {
  command: 'play',
  alias: ['mp3', 'audio', 'music', 'song', 'songs', 'ytmp3', 'yta', 'ytmusic'],
  description: 'Download YouTube audio as MP3',
  category: 'download',
  react: '🎵',
  usage: '.play <song name or YouTube link>',
  execute: async (socket, msg, args) => {
    const sender = msg.key.remoteJid;
    const query = args.join(' ').trim();

    if (!query) {
      return socket.sendMessage(sender, {
        text: '*YOUTUBE MP3 DOWNLOADER*\n\nUse: .play <song name or YouTube link>\nAliases: .mp3, .song, .ytmp3'
      }, { quoted: msg });
    }

    try {
      let video;
      let metadata;

      if (/^(https?:\/\/)?(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(query) || /^[a-zA-Z0-9_-]{11}$/.test(query)) {
        const searchResult = await yts(query.startsWith('http') ? query : `https://www.youtube.com/watch?v=${query}`);
        video = searchResult.videos?.[0];
        if (!video) throw new Error('Could not read the YouTube video details.');
        metadata = video;
      } else {
        const searchResult = await yts(query);
        video = searchResult.videos?.[0];
        if (!video) {
          return socket.sendMessage(sender, { text: 'No matching YouTube song was found. Try another title.' }, { quoted: msg });
        }
        metadata = video;
      }

      const result = await getYouTubeMP3(video.url);
      if (result.error || !result.downloadLink) {
        throw new Error(result.error || 'The MP3 download link could not be generated.');
      }

      const title = metadata.title || query;
      const caption = `*BELTAH-MD | YOUTUBE AUDIO*\n\n*TITLE:* ${title}\n*CHANNEL:* ${metadata.author?.name || 'Unknown'}\n*DURATION:* ${metadata.timestamp || 'Unknown'}\n*SOURCE:* ${metadata.url || video.url}\n\nPreparing your MP3 audio...`;

      if (metadata.thumbnail) {
        try {
          await socket.sendMessage(sender, { image: { url: metadata.thumbnail }, caption }, { quoted: msg });
        } catch {
          await socket.sendMessage(sender, { text: caption }, { quoted: msg });
        }
      } else {
        await socket.sendMessage(sender, { text: caption }, { quoted: msg });
      }

      await socket.sendMessage(sender, {
        audio: { url: result.downloadLink },
        mimetype: 'audio/mpeg',
        fileName: `${safeFileName(title)}.mp3`
      }, { quoted: msg });
    } catch (error) {
      console.error('BELTAH YouTube MP3 error:', error.message);
      await socket.sendMessage(sender, {
        text: `*MP3 DOWNLOAD FAILED*\n\n${error.message}\n\nPlease try again with another YouTube link or title.`
      }, { quoted: msg });
    }
  }
};
