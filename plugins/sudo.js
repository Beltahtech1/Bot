function cleanNumber(value) {
  const raw = String(value || '').trim();
  const jidPart = raw.includes('@') ? raw.split('@')[0] : raw;
  const number = jidPart.replace(/[^0-9]/g, '');
  return /^\\d{8,15}$/.test(number) ? number : '';
}

function getQuotedSender(msg) {
  const context = msg?.message?.extendedTextMessage?.contextInfo ||
    msg?.message?.imageMessage?.contextInfo ||
    msg?.message?.videoMessage?.contextInfo ||
    msg?.message?.documentMessage?.contextInfo;
  if (!context) return '';
  const candidate = context.participantAlt || context.remoteJidAlt ||
    context.participant || context.remoteJid;
  return cleanNumber(candidate);
}

module.exports = {
  command: 'sudo',
  aliases: ['owners', 'sudoers', 'ownerlist', 'sudolist'],
  description: 'List bot owners and per-instance sudo users; add or remove sudo access.',
  category: 'owner',
  react: '👑',
  async execute(sock, msg, args = [], instanceNumber, invokedCommand) {
    const chat = msg.key.remoteJid;
    const prefix = global.BELTAH_CONFIG?.PREFIX || '.';
    const role = typeof global.BELTAH_GET_OWNER_ROLE === 'function'
      ? global.BELTAH_GET_OWNER_ROLE(msg, instanceNumber)
      : null;
    const mayManage = ['SUPER OWNER', 'OWNER', 'CONNECTED ACCOUNT OWNER'].includes(role);
    const invoked = String(invokedCommand || '').toLowerCase();
    const action = ['sudoadd', 'sudoremove', 'sudolist'].includes(invoked)
      ? ({ sudoadd: 'add', sudoremove: 'remove', sudolist: 'list' })[invoked]
      : String(args[0] || 'list').toLowerCase();
    const targetArg = ['sudoadd', 'sudoremove'].includes(invoked) ? args[0] : args[1];
    const current = typeof global.BELTAH_LOAD_SUDOS === 'function'
      ? global.BELTAH_LOAD_SUDOS(instanceNumber)
      : [];

    if (['add', 'sudoadd', 'grant'].includes(action)) {
      if (!mayManage) return sock.sendMessage(chat, { text: '⛔ Only a super owner, configured owner, or the connected WhatsApp account can add sudo users.' }, { quoted: msg });
      let target = cleanNumber(targetArg);
      if (!target) target = getQuotedSender(msg);
      if (!target) return sock.sendMessage(chat, {
        text: 'Usage: ' + prefix + 'sudoadd 2547XXXXXXXX\nOr reply to the person’s message with ' + prefix + 'sudoadd'
      }, { quoted: msg });
      if ((global.BELTAH_SUPER_OWNERS || []).includes(target) ||
          target === String(process.env.OWNER_NUMBER || '').replace(/\\D/g, '') ||
          target === String(instanceNumber || '').replace(/\\D/g, '')) {
        return sock.sendMessage(chat, { text: 'ℹ️ That number already has owner-level access and does not need to be added as sudo.' }, { quoted: msg });
      }
      if (!current.includes(target)) current.push(target);
      global.BELTAH_SAVE_SUDOS?.(instanceNumber, current);
      return sock.sendMessage(chat, {
        text: '✅ SUDO ACCESS GRANTED\n\nNumber: +' + target +
          '\nInstance: +' + (String(instanceNumber || '').replace(/\\D/g, '') || 'current bot') +
          '\nThey can now use protected commands on this connected bot only.\nUse ' + prefix + 'sudolist to view access.'
      }, { quoted: msg });
    }

    if (['remove', 'del', 'delete', 'revoke', 'sudoRemove'.toLowerCase()].includes(action)) {
      if (!mayManage) return sock.sendMessage(chat, { text: '⛔ Only a super owner, configured owner, or the connected WhatsApp account can remove sudo users.' }, { quoted: msg });
      const target = cleanNumber(targetArg) || getQuotedSender(msg);
      if (!target) return sock.sendMessage(chat, { text: 'Usage: ' + prefix + 'sudoremove 2547XXXXXXXX (or reply to their message).' }, { quoted: msg });
      if (!current.includes(target)) return sock.sendMessage(chat, { text: 'ℹ️ +' + target + ' is not on this bot instance’s sudo list.' }, { quoted: msg });
      const updated = current.filter(value => value !== target);
      global.BELTAH_SAVE_SUDOS?.(instanceNumber, updated);
      return sock.sendMessage(chat, { text: '✅ Sudo access removed for +' + target + ' on this connected bot.' }, { quoted: msg });
    }

    const owner = String(process.env.OWNER_NUMBER || '').replace(/\\D/g, '');
    const lines = [
      '╭─〘 *BELTAH-MD ACCESS LIST* 〙',
      '┃❍ Your access: ' + (role || 'NOT AUTHORIZED'),
      '┃❍ SUPER OWNERS'
    ];
    (global.BELTAH_SUPER_OWNERS || []).forEach((value, index) => lines.push('┃❍ ' + (index + 1) + '. +' + value));
    lines.push('┃❍ CONFIGURED OWNER: ' + (owner ? '+' + owner : 'not configured'));
    lines.push('┃❍ CONNECTED ACCOUNT: +' + (String(instanceNumber || '').replace(/\\D/g, '') || 'unknown'));
    lines.push('┃❍ INSTANCE SUDO USERS');
    if (current.length) current.forEach((value, index) => lines.push('┃❍ ' + (index + 1) + '. +' + value));
    else lines.push('┃❍ No additional sudo users');
    lines.push('╰──────────⊷');
    lines.push('Add: ' + prefix + 'sudoadd 2547XXXXXXXX');
    lines.push('Or reply to a person’s message: ' + prefix + 'sudoadd');
    lines.push('Remove: ' + prefix + 'sudoremove 2547XXXXXXXX');
    lines.push('These sudo users apply only to this connected bot account.');
    return sock.sendMessage(chat, { text: lines.join('\\n') }, { quoted: msg });
  }
};