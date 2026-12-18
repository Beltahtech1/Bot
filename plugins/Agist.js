'use strict';

const axios = require('axios');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { pipeline } = require('stream');

const execFileAsync = promisify(execFile);
const pipelineAsync = promisify(pipeline);
const SCRAPER_URL = 'https://gist.githubusercontent.com/mrhansamala/c8b0a9588383ac16b1ec52a9b17b355f/raw/7a44b860924069048458136d0797b6eea425ed8a/scraper.py';

function safeFileName(value) {
  return path.basename(String(value || 'download.rar'))
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
    .slice(0, 100) || 'download.rar';
}

module.exports = {
  command: 'dl',
  aliases: ['fddl', 'fastdl'],
  description: 'Download a file from a supported FuckingFast link.',
  category: 'download',
  react: '⬇️',
  usage: '.dl <fuckingfast.co link>',

  async execute(socket, msg, args = []) {
    const chat = msg.key.remoteJid;
    const input = args.join(' ').trim();
    let scraperPath;
    let downloadPath;

    if (!input) {
      return socket.sendMessage(chat, {
        text: 'Usage: .dl <fuckingfast.co link>'
      }, { quoted: msg });
    }

    let parsed;
    try {
      parsed = new URL(input);
    } catch {
      return socket.sendMessage(chat, {
        text: 'Please provide a valid HTTPS FuckingFast link.'
      }, { quoted: msg });
    }

    const host = parsed.hostname.toLowerCase();
    if (parsed.protocol !== 'https:' || !(host === 'fuckingfast.co' || host.endsWith('.fuckingfast.co'))) {
      return socket.sendMessage(chat, {
        text: 'Only HTTPS links from fuckingfast.co are supported.'
      }, { quoted: msg });
    }

    try {
      await socket.sendMessage(chat, {
        text: '⬇️ Preparing your download. This may take a moment...'
      }, { quoted: msg });

      const tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'beltah-dl-'));
      scraperPath = path.join(tempDir, 'scraper.py');
      const response = await axios.get(SCRAPER_URL, {
        responseType: 'arraybuffer',
        timeout: 20000,
        maxContentLength: 2 * 1024 * 1024
      });
      await fs.promises.writeFile(scraperPath, response.data);

      const { stdout } = await execFileAsync('python3', [scraperPath, input], {
        timeout: 120000,
        maxBuffer: 1024 * 1024,
        windowsHide: true
      });

      const directLink = String(stdout || '').trim().split(/\r?\n/).pop();
      let directUrl;
      try {
        directUrl = new URL(directLink);
      } catch {
        throw new Error('The downloader did not return a valid file URL.');
      }
      if (directUrl.protocol !== 'https:') {
        throw new Error('The downloader returned an insecure file URL.');
      }

      const fromFragment = parsed.hash ? decodeURIComponent(parsed.hash.slice(1)) : '';
      const fileName = safeFileName(fromFragment || 'BELTAH-download.rar');
      downloadPath = path.join(tempDir, fileName);

      const fileResponse = await axios.get(directUrl.toString(), {
        responseType: 'stream',
        timeout: 120000,
        maxContentLength: 150 * 1024 * 1024,
        headers: { 'User-Agent': 'Mozilla/5.0' }
      });
      await pipelineAsync(fileResponse.data, fs.createWriteStream(downloadPath));

      const stat = await fs.promises.stat(downloadPath);
      if (!stat.size) throw new Error('The downloaded file is empty.');

      await socket.sendMessage(chat, {
        document: await fs.promises.readFile(downloadPath),
        fileName,
        mimetype: 'application/vnd.rar',
        caption: '✅ Your download is ready.'
      }, { quoted: msg });
    } catch (error) {
      console.error('[BELTAH DL]', error);
      const message = error.code === 'ENOENT'
        ? 'Python 3 is not installed on this host.'
        : String(error.message || 'Download failed.').slice(0, 450);
      await socket.sendMessage(chat, {
        text: '❌ Download failed: ' + message
      }, { quoted: msg });
    } finally {
      if (scraperPath) {
        try { await fs.promises.rm(path.dirname(scraperPath), { recursive: true, force: true }); } catch (_) {}
      }
    }
  }
};
