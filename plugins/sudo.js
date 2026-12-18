module.exports = {
  command: 'sudo',
  aliases: ['owners', 'sudoers', 'ownerlist'],
  description: 'Show the registered super owners and configured owner.',
  category: 'owner',
  react: '👑',
  async execute(sock, msg) {
    const chat = msg.key.remoteJid;
    const superOwners = global.BELTAH_SUPER_OWNERS || [];
    const owner = String(process.env.OWNER_NUMBER || '').replace(/\D/g, '');
    const role = typeof global.BELTAH_GET_OWNER_ROLE === 'function' ? global.BELTAH_GET_OWNER_ROLE(msg) : 'AUTHORIZED';
    const lines = [
      '╭─〘 *BELTAH-MD AUTHORIZED OWNERS* 〙',
      '┃❍ Your access: ' + (role || 'AUTHORIZED'),
      '┃❍ SUPER OWNERS'
    ];
    superOwners.forEach((number, index) => lines.push('┃❍ ' + (index + 1) + '. +' + number));
    lines.push('┃❍ OWNER');
    lines.push('┃❍ ' + (owner ? '+' + owner : 'OWNER_NUMBER is not configured'));
    lines.push('╰──────────⊷');
    lines.push('Both super owners and the configured owner can run protected commands.');
    lines.push('> Powered By Beltah Tech Team');
    await sock.sendMessage(chat, { text: lines.join('\n') }, { quoted: msg });
  }
};
