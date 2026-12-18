const STATUS_IMAGE = 'https://files.catbox.moe/5uli5p.jpeg';

function formatUptime(value) {
  const seconds = Math.floor(value);
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remaining = seconds % 60;
  return [days && days + ' days', hours && hours + ' hours', minutes && minutes + ' minutes', remaining + ' seconds'].filter(Boolean).join(' ');
}

module.exports = {
  command: 'uptime',
  aliases: ['runtime', 'up'],
  description: 'Show how long BELTAH-MD has been running.',
  category: 'info',
  react: '⏱️',
  async execute(sock, msg) {
    const config = global.BELTAH_CONFIG || {};
    const runtime = global.BELTAH_RUNTIME || {};
    const caption = [
      '╭━━━〔 ⏱️ BELTAH-MD UPTIME 〕━━━┈⊷',
      '┃ RUNNING FOR: ' + formatUptime(process.uptime()),
      '┃ PREFIX: ' + (config.PREFIX || '.'),
      '┃ ACTIVE SESSIONS: ' + (typeof runtime.getActiveSessions === 'function' ? runtime.getActiveSessions() : 'Unknown'),
      '┃ STATUS: STABLE',
      '╰━━━━━━━━━━━━━━━━━━━━━━┈⊷',
      '',
      'Thank you for using BELTAH-MD.',
      '> Powered by BELTAH TECH'
    ].join('\\n');

    try {
      await sock.sendMessage(msg.key.remoteJid, { image: { url: STATUS_IMAGE }, caption }, { quoted: msg });
    } catch (error) {
      console.error('BELTAH uptime image failed:', error.message);
      await sock.sendMessage(msg.key.remoteJid, { text: caption }, { quoted: msg });
    }
  }
};
