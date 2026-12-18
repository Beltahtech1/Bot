module.exports = {
  command: 'uptime',
  aliases: ['runtime', 'up'],
  description: 'Show how long BELTAH-MD has been running.',
  category: 'info',
  react: '⏱️',
  async execute(sock, msg) {
    const seconds = Math.floor(process.uptime());
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remaining = seconds % 60;
    const uptime = [days ? days + ' days' : '', hours ? hours + ' hours' : '', minutes ? minutes + ' minutes' : '', remaining + ' seconds'].filter(Boolean).join(', ');
    await sock.sendMessage(msg.key.remoteJid, {
      text: '╭─〘 *BELTAH-MD UPTIME* 〙\n┃❍ Running for: ' + uptime + '\n┃❍ Prefix: ' + ((global.BELTAH_CONFIG && global.BELTAH_CONFIG.PREFIX) || '.') + '\n╰──────────⊷\n> Powered By Beltah Tech Team'
    }, { quoted: msg });
  }
};
