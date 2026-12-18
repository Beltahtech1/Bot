const fs = require('fs');
const path = require('path');

module.exports = {
  command: 'plugincheck',
  aliases: ['checkplugins', 'plugintest'],
  description: 'Check plugin files and required command exports.',
  category: 'owner',
  react: '🧪',
  async execute(sock, msg) {
    const chat = msg.key.remoteJid;
    const dir = path.join(__dirname);
    const files = fs.readdirSync(dir).filter(name => name.endsWith('.js') && !name.startsWith('_'));
    const registry = global.BELTAH_COMMANDS;
    const loaded = registry instanceof Map ? new Set([...registry.values()]) : new Set();
    const issues = [];
    let valid = 0;
    for (const file of files) {
      try {
        const full = path.join(dir, file);
        const plugin = require(full);
        if (!plugin || typeof plugin.execute !== 'function' || !plugin.command) {
          issues.push(file + ': missing command or execute()');
          continue;
        }
        if (!loaded.has(plugin)) issues.push(file + ': file exports correctly but is not registered');
        else valid++;
      } catch (error) {
        issues.push(file + ': ' + String(error.message || error).slice(0, 180));
      }
    }
    const report = [
      '╭─〘 *BELTAH-MD PLUGIN CHECK* 〙',
      '┃❍ Plugin files: ' + files.length,
      '┃❍ Registered and valid: ' + valid,
      '┃❍ Issues: ' + issues.length,
      ...issues.slice(0, 15).map(item => '┃❍ ' + item),
      issues.length > 15 ? '┃❍ ...and ' + (issues.length - 15) + ' more' : '',
      '╰──────────⊷',
      issues.length ? '⚠️ Review the listed issues before updating.' : '✅ All discovered plugins passed the export check.',
      '> Powered By Beltah Tech Team'
    ].filter(Boolean).join('\n');
    await sock.sendMessage(chat, { text: report }, { quoted: msg });
  }
};
