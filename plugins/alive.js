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
    const seconds = Math.floor(process.uptime());
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const name = sock.user?.name || sock.user?.verifiedName || 'BELTAH-MD';
    const lines = [
      '╭─〘 *BELTAH-MD IS ONLINE* 〙',
      '┃❍ Account: ' + name,
      '┃❍ Status: CONNECTED',
      '┃❍ Prefix: ' + (config.PREFIX || '.'),
      '┃❍ Uptime: ' + [days ? days + 'd' : '', hours ? hours + 'h' : '', minutes ? minutes + 'm' : '', (seconds % 60) + 's'].filter(Boolean).join(' '),
      '┃❍ Active sessions: ' + (typeof runtime.getActiveSessions === 'function' ? runtime.getActiveSessions() : 'Unknown'),
      '╰──────────⊷',
      '> Powered By Beltah Tech Team'
    ];
    await sock.sendMessage(chat, { text: lines.join('\n') }, { quoted: msg });
  }
};
