'use strict';

const { groupContext, targetFromMessage, participantMatches } = require('../lib/group-command-utils');

module.exports = {
  command: 'demote',
  aliases: ['d', 'dismiss', 'removeadmin', 'dmt'],
  description: 'Demote a group administrator.',
  category: 'admin',
  react: '⬇️',
  usage: '.demote @user (or reply to their message)',
  async execute(sock, msg, args = []) {
    const chat = msg.key.remoteJid;
    try {
      const context = await groupContext(sock, msg);
      const target = targetFromMessage(msg, args);
      if (!target) {
        return sock.sendMessage(chat, {
          text: 'Mention an admin, provide their number, or reply to their message with .demote.'
        }, { quoted: msg });
      }
      if (participantMatches({ id: target }, context.botCandidates)) {
        return sock.sendMessage(chat, { text: 'The bot cannot demote itself.' }, { quoted: msg });
      }
      const member = context.participants.find(p => participantMatches(p, [target]));
      if (!member) {
        return sock.sendMessage(chat, { text: 'That user is not a member of this group.' }, { quoted: msg });
      }
      if (!member.admin) {
        return sock.sendMessage(chat, { text: 'That user is not currently a group admin.' }, { quoted: msg });
      }
      await sock.groupParticipantsUpdate(chat, [target], 'demote');
      await sock.sendMessage(chat, {
        text: '✅ The selected group admin has been demoted.'
      }, { quoted: msg });
    } catch (error) {
      await sock.sendMessage(chat, {
        text: '❌ Demote failed: ' + String(error.message || error).slice(0, 350)
      }, { quoted: msg });
    }
  }
};
