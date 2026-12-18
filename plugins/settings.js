const fs = require('fs-extra');
const path = require('path');

const KEYS = {
  welcome: 'WELCOME',
  autotyping: 'AUTO_TYPING',
  autorecording: 'AUTO_RECORDING',
  autoview: 'AUTO_VIEW_STATUS',
  autolike: 'AUTO_LIKE_STATUS',
  autovoice: 'AUTO_VOICE'
};

function settingsFile() {
  return path.join(process.env.DATA_DIR || path.join(__dirname, '..', 'data'), 'bot-settings.json');
}
async function save(config) {
  const file = settingsFile();
  await fs.ensureDir(path.dirname(file));
  const data = {};
  for (const key of ['PREFIX', ...Object.values(KEYS)]) data[key] = config[key];
  await fs.writeJson(file, data, { spaces: 2 });
}

module.exports = {
  command: 'settings',
  aliases: ['botsettings'],
  description: 'View or change the bot prefix and automation settings.',
  category: 'owner',
  react: '⚙️',
  async execute(sock, msg, args = []) {
    const chat = msg.key.remoteJid;
    const config = global.BELTAH_CONFIG;
    const action = String(args[0] || '').toLowerCase();
    if (!action || action === 'show' || action === 'list') {
      const lines = [
        '╭─〘 *BELTAH-MD SETTINGS* 〙',
        '┃❍ Prefix: ' + config.PREFIX,
        ...Object.entries(KEYS).map(([name, key]) => '┃❍ ' + name + ': ' + ((config[key] === true || String(config[key]).toLowerCase() === 'true') ? 'ON' : 'OFF')),
        '╰──────────⊷',
        'Commands:',
        config.PREFIX + 'settings prefix !',
        config.PREFIX + 'settings autotyping on',
        config.PREFIX + 'settings welcome off',
        '> Powered By Beltah Tech Team'
      ];
      return sock.sendMessage(chat, { text: lines.join('\n') }, { quoted: msg });
    }
    if (action === 'prefix') {
      const prefix = String(args[1] || '');
      if (!prefix || prefix.length > 3 || /\s/.test(prefix)) {
        return sock.sendMessage(chat, { text: 'Usage: ' + config.PREFIX + 'settings prefix ! (1–3 non-space characters)' }, { quoted: msg });
      }
      config.PREFIX = prefix;
      await save(config);
      return sock.sendMessage(chat, { text: '✅ Command prefix changed to: ' + prefix + '\nThis change is active now and will persist after restart.' }, { quoted: msg });
    }
    const key = KEYS[action];
    if (!key) {
      return sock.sendMessage(chat, {
        text: '❓ Unknown setting: ' + action + '\nUse ' + config.PREFIX + 'settings to view supported settings.'
      }, { quoted: msg });
    }
    const value = String(args[1] || '').toLowerCase();
    if (!['on', 'off', 'true', 'false'].includes(value)) {
      return sock.sendMessage(chat, { text: 'Usage: ' + config.PREFIX + 'settings ' + action + ' on|off' }, { quoted: msg });
    }
    config[key] = ['on', 'true'].includes(value) ? 'true' : 'false';
    await save(config);
    await sock.sendMessage(chat, {
      text: '✅ ' + action + ' is now ' + (config[key] === 'true' ? 'ON' : 'OFF') + '. The setting is active immediately and persists after restart.'
    }, { quoted: msg });
  }
};
