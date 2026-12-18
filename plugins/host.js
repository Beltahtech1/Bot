const os = require('os');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

function detectPlatform() {
  const e = process.env;
  if (e.RENDER) return 'Render';
  if (e.DYNO) return 'Heroku';
  if (e.KOYEB_APP_NAME || e.KOYEB_INSTANCE_ID) return 'Koyeb';
  if (e.REPL_ID || e.REPLIT_DEPLOYMENT) return 'Replit';
  if (e.RAILWAY_ENVIRONMENT || e.RAILWAY_PROJECT_ID) return 'Railway';
  if (e.FLY_APP_NAME) return 'Fly.io';
  if (e.VERCEL) return 'Vercel (serverless; not suitable for a persistent Baileys socket)';
  if (fs.existsSync('/.dockerenv') || e.DOCKER_CONTAINER) return 'Docker / container';
  if (process.platform === 'linux') return 'Linux server / VPS (provider not identified)';
  if (process.platform === 'win32') return 'Windows host';
  if (process.platform === 'darwin') return 'macOS host';
  return 'Unknown / self-managed host';
}

function gitInfo(root) {
  try {
    const branch = execFileSync('git', ['branch', '--show-current'], {
      cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000
    }).trim();
    const remote = execFileSync('git', ['remote', 'get-url', 'origin'], {
      cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000
    }).trim();

    let safeRemote = remote;
    try {
      const parsed = new URL(remote);
      safeRemote = parsed.host + parsed.pathname;
    } catch {
      safeRemote = remote.replace(/^[^@]+@/, '').replace(/:[^:]+$/, '');
    }

    return { available: true, branch: branch || 'detached HEAD', remote: safeRemote };
  } catch {
    return { available: false, branch: 'not available', remote: 'not available' };
  }
}

module.exports = {
  command: 'host',
  aliases: ['where', 'hosting', 'platform', 'runtime', 'serverinfo', 'botlocation'],
  description: 'Show the hosting platform and runtime location',
  category: 'info',
  react: '🖥️',

  async execute(sock, msg) {
    const chat = msg.key.remoteJid;
    const root = path.resolve(__dirname, '..');
    const git = gitInfo(root);
    const manager = process.env.pm_id !== undefined ? 'PM2' :
      process.env.DYNO ? 'Heroku dyno manager' :
      process.env.RENDER ? 'Render service manager' :
      process.env.KOYEB_APP_NAME ? 'Koyeb service manager' :
      process.env.REPL_ID ? 'Replit' :
      process.env.RAILWAY_ENVIRONMENT ? 'Railway' :
      process.env.FLY_APP_NAME ? 'Fly.io' : 'Not detected';

    const region = process.env.RENDER_REGION || process.env.FLY_REGION ||
      process.env.RAILWAY_REPLICA_REGION || process.env.AWS_REGION ||
      process.env.REGION || process.env.LOCATION || 'Not exposed by host';

    const report = [
      '*BELTAH-MD HOSTING DETAILS*',
      '',
      '*Platform:* ' + detectPlatform(),
      '*Operating system:* ' + os.type() + ' ' + os.release(),
      '*Architecture:* ' + os.arch(),
      '*Host region:* ' + region,
      '*Node.js:* ' + process.version,
      '*Process manager:* ' + manager,
      '*Project directory:* ' + root,
      '*Git checkout:* ' + (git.available ? 'Available' : 'Not available'),
      '*Git branch:* ' + git.branch,
      '*Git remote:* ' + git.remote,
      '*Process uptime:* ' + Math.floor(process.uptime() / 60) + ' minutes',
      '',
      '_Private credentials and environment secrets are not displayed._'
    ].join('\n');

    await sock.sendMessage(chat, { text: report }, { quoted: msg });
  }
};
