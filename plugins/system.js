const os = require('os');

function duration(seconds) {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return [d ? d + 'd' : '', h ? h + 'h' : '', m ? m + 'm' : '', s + 's'].filter(Boolean).join(' ');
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
    const lines = [
      '╭─〘 *BELTAH-MD SYSTEM HEALTH* 〙',
      '┃❍ Status: ONLINE',
      '┃❍ Node.js: ' + process.version,
      '┃❍ Platform: ' + os.platform() + ' / ' + os.arch(),
      '┃❍ Hostname: ' + os.hostname(),
      '┃❍ CPU cores: ' + cpu.length,
      '┃❍ System RAM: ' + (used / 1024 / 1024 / 1024).toFixed(2) + ' GB / ' + (total / 1024 / 1024 / 1024).toFixed(2) + ' GB',
      '┃❍ Process RSS: ' + (memory.rss / 1024 / 1024).toFixed(1) + ' MB',
      '┃❍ Heap used: ' + (memory.heapUsed / 1024 / 1024).toFixed(1) + ' MB',
      '┃❍ Process uptime: ' + duration(process.uptime()),
      '┃❍ Active WhatsApp sessions: ' + connected,
      '┃❍ Prefix: ' + ((global.BELTAH_CONFIG && global.BELTAH_CONFIG.PREFIX) || '.'),
      '╰──────────⊷',
      '> Powered By Beltah Tech Team'
    ];
    await sock.sendMessage(chat, { text: lines.join('\n') }, { quoted: msg });
  }
};
