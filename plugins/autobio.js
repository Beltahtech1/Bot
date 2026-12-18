'use strict';

module.exports = {
  command: 'autobio',
  aliases: ['bio', 'setbio', 'mybio'],
  description: 'Update the connected WhatsApp account About text.',
  category: 'owner',
  react: '📝',
  usage: '.autobio <new About text>',
  async execute(sock, msg, args = []) {
    const chat = msg.key.remoteJid;
    const about = args.join(' ').trim();
    if (!about) {
      return sock.sendMessage(chat, {
        text: 'Usage: .autobio <new About text>\nKeep it short (maximum 139 characters).'
      }, { quoted: msg });
    }
    if (about.length > 139) {
      return sock.sendMessage(chat, {
        text: 'Your About text is ' + about.length + ' characters. Please keep it to 139 characters or fewer.'
      }, { quoted: msg });
    }
    if (typeof sock.updateProfileStatus !== 'function') {
      return sock.sendMessage(chat, {
        text: 'This Baileys connection does not support updating the profile About text.'
      }, { quoted: msg });
    }
    try {
      await sock.updateProfileStatus(about);
      await sock.sendMessage(chat, {
        text: '✅ WhatsApp About text updated successfully.\n\n' + about
      }, { quoted: msg });
    } catch (error) {
      console.error('[BELTAH AUTOBIO]', error);
      await sock.sendMessage(chat, {
        text: '❌ Could not update the About text: ' + String(error.message || error).slice(0, 300)
      }, { quoted: msg });
    }
  }
};
