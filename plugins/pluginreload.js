module.exports = {
  command: 'pluginreload',
  aliases: ['reloadplugins', 'refreshplugins'],
  description: 'Reload all command plugins without restarting the WhatsApp session.',
  category: 'owner',
  react: '♻️',
  async execute(sock, msg) {
    const chat = msg.key.remoteJid;
    if (typeof global.BELTAH_RELOAD_PLUGINS !== 'function') {
      return sock.sendMessage(chat, {
        text: '❌ Plugin hot-reload is unavailable in this build. Restart the bot to reload plugins.'
      }, { quoted: msg });
    }
    try {
      const result = global.BELTAH_RELOAD_PLUGINS();
      const text = [
        '╭─〘 *BELTAH-MD PLUGIN RELOAD* 〙',
        '┃❍ Loaded: ' + result.loaded.length,
        '┃❍ Failed: ' + result.failed.length,
        ...result.failed.slice(0, 10).map(item => '┃❍ ' + item),
        '╰──────────⊷',
        result.failed.length ? '⚠️ Some plugins could not be loaded.' : '✅ All plugins were reloaded.',
        '> Powered By Beltah Tech Team'
      ].join('\n');
      await sock.sendMessage(chat, { text }, { quoted: msg });
    } catch (error) {
      await sock.sendMessage(chat, {
        text: '❌ Plugin reload failed: ' + String(error.message || error).slice(0, 500)
      }, { quoted: msg });
    }
  }
};
