const os = require('os');
const STATUS_IMAGE = 'https://files.catbox.moe/5uli5p.jpeg';

function duration(seconds) {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return [d && d + 'd', h && h + 'h', m && m + 'm', s + 's'].filter(Boolean).join(' ');
}

function mb(value) {
  return (value / 1024 / 1024).toFixed(1) + ' MB';
}

module.exports = {
  command: 'system',
  aliases: ['sysinfo', 'serverinfo', 'health'],
  description: 'Show live bot and server health information.',
  category: 'info',
  react: '🖥️',
  async execute(sock, msg) {
    const chat = msg.key.remoteJid;
    const memory = process.memoryUsage();
    const total = os.totalmem();
    const used = total - os.freemem();
    const runtime = global.BELTAH_RUNTIME || {};
    const connected = typeof runtime.getActiveSessions === 'function' ? runtime.getActiveSessions() : 'Unknown';
    const cpu = os.cpus();
    const caption = [
      '╭━━━〔 🖥️ BELTAH-MD SYSTEM REPORT 〕━━━┈⊷',
      '┃ STATUS: ONLINE',
      '┃ NODE.JS: ' + process.version,
      '┃ PLATFORM: ' + os.platform() + ' / ' + os.arch(),
      '┃ HOST: ' + os.hostname(),
      '┃ CPU CORES: ' + cpu.length,
      '┃ SYSTEM RAM: ' + (used / 1073741824).toFixed(2) + ' / ' + (total / 1073741824).toFixed(2) + ' GB',
      '┃ PROCESS RSS: ' + mb(memory.rss),
      '┃ HEAP USED: ' + mb(memory.heapUsed),
      '┃ PROCESS UPTIME: ' + duration(process.uptime()),
      '┃ ACTIVE WHATSAPP SESSIONS: ' + connected,
      '┃ PREFIX: ' + ((global.BELTAH_CONFIG && global.BELTAH_CONFIG.PREFIX) || '.'),
      '╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━┈⊷',
      '',
      '> Live server diagnostics • BELTAH TECH'
    ].join('\\n');

    try {
      await sock.sendMessage(chat, { image: { url: STATUS_IMAGE }, caption }, { quoted: msg });
    } catch (error) {
      console.error('BELTAH system image failed:', error.message);
      await sock.sendMessage(chat, { text: caption }, { quoted: msg });
    }
  }
};
