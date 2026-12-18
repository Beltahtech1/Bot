'use strict';

const { groupContext, targetFromMessage } = require('../lib/group-command-utils');

module.exports = {
  command: 'kick',
  aliases: ['remove', 'kickmember', 'delmember'],
  description: 'Remove a member from the group.',
  category: 'group',
  react: '👢',
  usage: '.kick @user (or reply to their message)',
  async execute(sock, msg, args = []) {
    const chat = msg.key.remoteJid;
    try {
      await groupContext(sock, msg);
      const target = targetFromMessage(msg, args);
      if (!target) {
        return sock.sendMessage(chat, {
          text: 'Mention a member, provide their number, or reply to their message with .kick.'
        }, { quoted: msg });
      }
      await sock.groupParticipantsUpdate(chat, [target], 'remove');
      await sock.sendMessage(chat, {
        text: '✅ The selected member has been removed from the group.'
      }, { quoted: msg });
    } catch (error) {
      await sock.sendMessage(chat, {
        text: '❌ Kick failed: ' + String(error.message || error).slice(0, 350)
      }, { quoted: msg });
    }
  }
};
