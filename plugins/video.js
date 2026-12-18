const yts = require('yt-search');
const { getYouTubeMP4, normalizeYouTubeLink } = require('../lib/downloaders/youtube');

function safeFileName(value) {
  return String(value || 'BELTAH-MD Video')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
    .trim()
    .slice(0, 90) || 'BELTAH-MD Video';
}

module.exports = {
  command: 'video',
  alias: ['ytmp4', 'mp4', 'ytv', 'vid', 'ytvid', 'ytvideo', 'ytvideos'],
  description: 'Download YouTube videos as MP4',
  category: 'download',
  react: '🎬',
  usage: '.video <video name or YouTube link>',
  execute: async (socket, msg, args) => {
    const sender = msg.key.remoteJid;
    const query = args.join(' ').trim();

    if (!query) {
      return socket.sendMessage(sender, {
        text: '*YOUTUBE MP4 DOWNLOADER*\n\nUse: .video <video name or YouTube link>\nAliases: .mp4, .ytmp4'
      }, { quoted: msg });
    }

    try {
      const isDirectLink = /^https?:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(query) || /^[a-zA-Z0-9_-]{11}$/.test(query);
      let video;

      if (isDirectLink) {
        video = {
          url: normalizeYouTubeLink(query),
          title: /^[a-zA-Z0-9_-]{11}$/.test(query) ? 'YouTube Video' : query,
          author: null,
          timestamp: 'Unknown',
          views: 0
        };
      } else {
        const searchResult = await yts(query);
        video = searchResult.videos?.[0];
        if (!video) {
          return socket.sendMessage(sender, { text: 'No matching YouTube video was found. Try another title or link.' }, { quoted: msg });
        }
      }

      const result = await getYouTubeMP4(video.url);
      if (result.error || !result.downloadLink) {
        throw new Error(result.error || 'The MP4 download link could not be generated.');
      }

      const title = safeFileName(video.title);
      const caption = '*BELTAH-MD | YOUTUBE VIDEO*\n\n*TITLE:* ' + video.title +
        '\n*CHANNEL:* ' + (video.author?.name || 'Unknown') +
        '\n*DURATION:* ' + (video.timestamp || 'Unknown') +
        '\n*VIEWS:* ' + Number(video.views || 0).toLocaleString() +
        '\n*SOURCE:* ' + video.url + '\n\nSending your MP4 video...';

      await socket.sendMessage(sender, {
        video: { url: result.downloadLink },
        mimetype: 'video/mp4',
        fileName: title + '.mp4',
        caption
      }, { quoted: msg });
    } catch (error) {
      console.error('BELTAH YouTube MP4 error:', error.message);
      await socket.sendMessage(sender, {
        text: '*MP4 DOWNLOAD FAILED*\n\n' + error.message + '\n\nPlease try again with another YouTube link or title.'
      }, { quoted: msg });
    }
  }
};
