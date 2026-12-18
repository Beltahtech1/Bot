const fs = require('fs');
const path = require('path');
const os = require('os');
const archiver = require('archiver');
const { PassThrough } = require('stream');

module.exports = {
  command: 'backup',
  aliases: ['databackup', 'backupdata'],
  description: 'Create and send a ZIP backup of bot data and settings.',
  category: 'owner',
  react: '🗄️',
  async execute(sock, msg) {
    const chat = msg.key.remoteJid;
    const dataDir = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
    const settingsFile = path.join(dataDir, 'bot-settings.json');
    const output = new PassThrough();
    const chunks = [];
    output.on('data', chunk => chunks.push(chunk));
    try {
      const archive = archiver('zip', { zlib: { level: 6 } });
      const completed = new Promise((resolve, reject) => {
        output.on('end', resolve);
        output.on('error', reject);
        archive.on('error', reject);
      });
      archive.pipe(output);
      if (fs.existsSync(dataDir)) archive.directory(dataDir, 'data');
      if (fs.existsSync(settingsFile)) archive.file(settingsFile, { name: 'bot-settings.json' });
      archive.append(JSON.stringify({
        application: 'BELTAH-MD',
        createdAt: new Date().toISOString(),
        note: 'WhatsApp session credentials are intentionally excluded.'
      }, null, 2), { name: 'BACKUP-INFO.json' });
      await archive.finalize();
      await completed;
      const buffer = Buffer.concat(chunks);
      if (!buffer.length) throw new Error('Backup archive was empty.');
      await sock.sendMessage(chat, {
        document: buffer,
        mimetype: 'application/zip',
        fileName: 'BELTAH-MD-data-backup-' + new Date().toISOString().replace(/[:.]/g, '-') + '.zip',
        caption: '✅ BELTAH-MD data backup created. WhatsApp session credentials are excluded for security.'
      }, { quoted: msg });
    } catch (error) {
      console.error('BELTAH backup failed:', error);
      await sock.sendMessage(chat, {
        text: '❌ Backup failed: ' + String(error.message || error).slice(0, 400)
      }, { quoted: msg });
    }
  }
};
