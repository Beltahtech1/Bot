function extractLinkText(msg) {
  const message = msg?.message || {};
  const context = message.extendedTextMessage?.contextInfo ||
    message.imageMessage?.contextInfo ||
    message.videoMessage?.contextInfo ||
    message.documentMessage?.contextInfo;
  const quoted = context?.quotedMessage || {};
  const quotedText = quoted.conversation ||
    quoted.extendedTextMessage?.text ||
    quoted.imageMessage?.caption ||
    quoted.videoMessage?.caption ||
    quoted.documentMessage?.caption || '';
  return String(quotedText);
}

function extractInviteCode(value) {
  const input = String(value || '').trim();
  if (!input) return '';
  const match = input.match(/(?:https?:\/\/)?(?:www\.)?(?:whatsapp\.com|wa\.me)\/channel\/([A-Za-z0-9_-]+)/i);
  if (match) return match[1];
  if (/^[A-Za-z0-9_-]{10,}$/.test(input)) return input;
  return '';
}

module.exports = {
  command: 'channeljid',
  aliases: [
    'getchanneljid',
    'channelid',
    'getchannelid',
    'newsletterjid',
    'getnewsletterjid',
    'jidchannel',
    'chjid'
  ],
  description: 'Resolve a WhatsApp channel invite link into its newsletter JID.',
  category: 'tools',
  react: '🔎',
  async execute(sock, msg, args = []) {
    const chat = msg.key.remoteJid;
    const supplied = args.join(' ').trim() || extractLinkText(msg);
    const directJid = supplied.match(/[0-9]+@newsletter/);
    if (directJid) {
      return sock.sendMessage(chat, {
        text: '✅ *WHATSAPP CHANNEL JID*\n\n' + directJid[0]
      }, { quoted: msg });
    }

    const inviteCode = extractInviteCode(supplied);
    if (!inviteCode) {
      return sock.sendMessage(chat, {
        text: 'Send a WhatsApp channel invite link with the command.\n\nExample:\n.channeljid https://whatsapp.com/channel/XXXXXXXXXXXX\n\nYou can also reply to a message containing the channel link with .channeljid.'
      }, { quoted: msg });
    }

    if (typeof sock.newsletterMetadata !== 'function') {
      return sock.sendMessage(chat, {
        text: '❌ This Baileys connection does not support channel metadata lookup. Update Baileys and reconnect the bot.'
      }, { quoted: msg });
    }

    try {
      const metadata = await sock.newsletterMetadata('invite', inviteCode);
      const jid = metadata?.id || metadata?.jid;
      if (!jid || !String(jid).endsWith('@newsletter')) {
        throw new Error('WhatsApp did not return a valid newsletter JID.');
      }

      const lines = [
        '╭─〘 *WHATSAPP CHANNEL DETAILS* 〙',
        '┃❍ Name: ' + (metadata.name || 'Unavailable'),
        '┃❍ Channel JID: ' + jid
      ];
      if (Number.isFinite(Number(metadata.subscribers))) {
        lines.push('┃❍ Subscribers: ' + Number(metadata.subscribers).toLocaleString());
      }
      lines.push('╰──────────⊷');
      lines.push('Copy the JID above to use it in your bot configuration.');
      await sock.sendMessage(chat, { text: lines.join('\n') }, { quoted: msg });
    } catch (error) {
      console.error('BELTAH: Channel JID lookup failed:', error);
      await sock.sendMessage(chat, {
        text: '❌ Could not resolve that channel link. Check that it is a valid, publicly accessible WhatsApp channel invite link and try again.\n\nDetails: ' + String(error.message || error).slice(0, 180)
      }, { quoted: msg });
    }
  }
};
