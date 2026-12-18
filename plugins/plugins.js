const path = require('path');

function uniquePlugins() {
  const registry = global.BELTAH_COMMANDS;
  if (!(registry instanceof Map)) return [];
  return [...new Set(registry.values())].sort((a, b) =>
    String(a.command).localeCompare(String(b.command))
  );
}

module.exports = {
  command: 'plugins',
  aliases: ['pluginlist', 'extensions'],
  description: 'List installed commands and plugin categories.',
  category: 'owner',
  react: '🧩',
  async execute(sock, msg, args = []) {
    const chat = msg.key.remoteJid;
    const plugins = uniquePlugins();
    const category = String(args[0] || '').toLowerCase();
    const filtered = category
      ? plugins.filter(p => String(p.category || 'extra').toLowerCase() === category)
      : plugins;
    if (!filtered.length) {
      return sock.sendMessage(chat, {
        text: category
          ? 'No plugins found in category: ' + category
          : 'No plugins are currently registered.'
      }, { quoted: msg });
    }
    const lines = filtered.map((p, i) =>
      (i + 1) + '. ' + global.BELTAH_CONFIG.PREFIX + p.command +
      ' [' + (p.category || 'extra') + ']'
    );
    const text = [
      '╭─〘 *BELTAH-MD PLUGIN MANAGER* 〙',
      '┃❍ Loaded plugins: ' + filtered.length,
      '┃❍ Registered command aliases: ' + global.BELTAH_COMMANDS.size,
      ...lines.map(line => '┃❍ ' + line),
      '╰──────────⊷',
      '> Powered By Beltah Tech Team'
    ].join('\n');
    await sock.sendMessage(chat, { text }, { quoted: msg });
  }
};
