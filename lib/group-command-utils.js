'use strict';

function normalizeJid(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (raw.includes('@')) {
    const [user, server] = raw.split('@');
    return user.split(':')[0] + '@' + server;
  }
  const digits = raw.replace(/\D/g, '');
  return digits ? digits + '@s.whatsapp.net' : '';
}

function jidIdentity(value) {
  const jid = normalizeJid(value);
  if (!jid) return '';
  const [user, server] = jid.split('@');
  return server === 's.whatsapp.net' || server === 'c.us' ? user.replace(/\D/g, '') : jid;
}

function contextInfo(msg) {
  const message = msg?.message || {};
  return message.extendedTextMessage?.contextInfo ||
    message.imageMessage?.contextInfo ||
    message.videoMessage?.contextInfo ||
    message.documentMessage?.contextInfo ||
    message.stickerMessage?.contextInfo || {};
}

function targetFromMessage(msg, args = []) {
  const context = contextInfo(msg);
  const quoted = context.participantAlt || context.participant;
  if (quoted) return normalizeJid(quoted);
  const mentioned = context.mentionedJid?.[0];
  if (mentioned) return normalizeJid(mentioned);
  const token = String(args[0] || '').replace(/^@/, '');
  return normalizeJid(token);
}

function participantMatches(participant, candidates) {
  const ids = [
    participant?.id, participant?.jid, participant?.phoneNumber,
    participant?.lid, participant?.phoneNumberJid
  ].map(normalizeJid).filter(Boolean);
  const identities = new Set(ids.map(jidIdentity));
  return candidates.some(value => {
    const jid = normalizeJid(value);
    return jid && (ids.includes(jid) || identities.has(jidIdentity(jid)));
  });
}

async function groupContext(sock, msg) {
  const chat = msg.key.remoteJid;
  if (!chat || !chat.endsWith('@g.us')) throw new Error('This command can only be used in a group.');
  const metadata = await sock.groupMetadata(chat);
  const participants = Array.isArray(metadata?.participants) ? metadata.participants : [];
  const senderCandidates = msg.key.fromMe
    ? [sock.user?.id, sock.user?.lid]
    : [msg.key.participant, msg.key.participantAlt, msg.key.senderPn];
  const botCandidates = [sock.user?.id, sock.user?.lid];
  const sender = participants.find(p => participantMatches(p, senderCandidates));
  const bot = participants.find(p => participantMatches(p, botCandidates));
  if (!sender?.admin) throw new Error('Only group admins can use this command.');
  if (!bot?.admin) throw new Error('Please make the bot an admin first.');
  return { chat, participants, botCandidates };
}

module.exports = { normalizeJid, targetFromMessage, participantMatches, groupContext };
