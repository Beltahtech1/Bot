const axios = require('axios');

const BASE_URL = 'https://noobs-api.top';
const REQUEST_TIMEOUT = 30000;

function normalizeYouTubeLink(input) {
  const value = String(input || '').trim();
  if (!value) throw new Error('A YouTube video link or ID is required.');

  if (/^[a-zA-Z0-9_-]{11}$/.test(value)) {
    return `https://www.youtube.com/watch?v=${value}`;
  }

  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('Invalid YouTube link or video ID.');
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (!['youtube.com', 'm.youtube.com', 'youtu.be', 'music.youtube.com'].includes(host)) {
    throw new Error('Only YouTube links are supported.');
  }

  return value;
}

async function getYouTubeDownload(video, format = 'mp3') {
  try {
    const normalizedFormat = String(format).toLowerCase();
    if (!['mp3', 'mp4'].includes(normalizedFormat)) {
      return { error: 'Unsupported format. Use mp3 or mp4.', downloadLink: null };
    }

    const link = normalizeYouTubeLink(video);
    const apiURL = `${BASE_URL}/dipto/ytDl3?link=${encodeURIComponent(link)}&format=${normalizedFormat}`;
    const { data } = await axios.get(apiURL, {
      timeout: REQUEST_TIMEOUT,
      headers: { Accept: 'application/json' }
    });

    if (!data?.success || typeof data.downloadLink !== 'string' || !/^https?:\/\//i.test(data.downloadLink)) {
      return {
        error: data?.message || 'Failed to retrieve the YouTube download link.',
        downloadLink: null,
        data: data || null
      };
    }

    return { error: null, downloadLink: data.downloadLink, data };
  } catch (err) {
    return {
      error: err.response?.data?.message || err.message || 'YouTube download service is unavailable.',
      downloadLink: null
    };
  }
}

async function getYouTubeMP3(video) {
  return getYouTubeDownload(video, 'mp3');
}

async function getYouTubeMP4(video) {
  return getYouTubeDownload(video, 'mp4');
}

module.exports = {
  getYouTubeDownload,
  getYouTubeMP3,
  getYouTubeMP4,
  normalizeYouTubeLink
};
