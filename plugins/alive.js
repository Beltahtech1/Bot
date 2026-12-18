const STATUS_IMAGE = 'https://files.catbox.moe/5uli5p.jpeg';

function formatUptime(value) {
  const seconds = Math.floor(value);
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remaining = seconds % 60;
  return [days && days + 'd', hours && hours + 'h', minutes && minutes + 'm', remaining + 's'].filter(Boolean).join(' ');
}

module.exports = {
  command: 'alive',
  aliases: ['online', 'botstatus'],
  description: 'Show the current bot connection status.',
  category: 'info',
  react: '💚',
  async execute(sock, msg) {
    const chat = msg.key.remoteJid;
    const config = global.BELTAH_CONFIG || {};
    const runtime = global.BELTAH_RUNTIME || {};
    const name = sock.user?.name || sock.user?.verifiedName || 'BELTAH-MD';
    const caption = [
      '╭━━━〔 ⚡ BELTAH-MD IS ONLINE ⚡ 〕━━━┈⊷',
      '┃ ACCOUNT: ' + name,
      '┃ STATUS: CONNECTED',
      '┃ PREFIX: ' + (config.PREFIX || '.'),
      '┃ UPTIME: ' + formatUptime(process.uptime()),
      '┃ ACTIVE SESSIONS: ' + (typeof runtime.getActiveSessions === 'function' ? runtime.getActiveSessions() : 'Unknown'),
      '╰━━━━━━━━━━━━━━━━━━━━━━┈⊷',
      '',
      'Your assistant is active and ready.',
      '> Powered by BELTAH TECH'
    ].join('\\n');

    try {
      await sock.sendMessage(chat, { image: { url: STATUS_IMAGE }, caption }, { quoted: msg });
    } catch (error) {
      console.error('BELTAH alive image failed:', error.message);
      await sock.sendMessage(chat, { text: caption }, { quoted: msg });
    }
  }
};
