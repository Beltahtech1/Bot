const { execFile } = require('child_process');
const { promisify } = require('util');
const fs = require('fs');
const path = require('path');

const MAIN_SUDO_NUMBERS = ['254114141192', '254737681758'];

const execFileAsync = promisify(execFile);
const ROOT = path.resolve(__dirname, '..');

function isOwner(msg, instanceNumber) {
  if (typeof global.BELTAH_IS_AUTHORIZED === 'function') return global.BELTAH_IS_AUTHORIZED(msg, instanceNumber);
  const configured = String(process.env.OWNER_NUMBER || '').replace(/\D/g, '');
  const allowed = [...MAIN_SUDO_NUMBERS, ...(configured ? [configured] : [])];
  const key = msg?.key || {};
  const candidates = [key.participantAlt, key.remoteJidAlt, key.senderPn, key.participantPn, key.participant, key.remoteJid];
  return candidates.some(value => {
    const raw = String(value || '').trim();
    if (/@lid$/i.test(raw)) return false;
    const jid = raw.split('@');
    if (jid[1] && !['s.whatsapp.net', 'c.us'].includes(jid[1])) return false;
    const number = jid[0].replace(/\D/g, '');
    return number && allowed.includes(number);
  });
}

async function run(command, args, timeout = 120000) {
  const executable = command === 'npm' && process.platform === 'win32' ? 'npm.cmd' : command;
  return execFileAsync(executable, args, {
    cwd: ROOT,
    timeout,
    maxBuffer: 5 * 1024 * 1024,
    windowsHide: true,
    shell: process.platform === 'win32' && command === 'npm',
    env: process.env
  });
}

module.exports = {
  command: 'update',
  aliases: ['upgrade', 'selfupdate', 'syncbot', 'pullbot', 'refreshbot'],
  description: 'Safely pull the latest GitHub version and install dependencies',
  category: 'owner',
  react: '🔄',

  async execute(sock, msg, args = [], instanceNumber) {
    const chat = msg.key.remoteJid;

    if (!isOwner(msg, instanceNumber)) {
      return sock.sendMessage(chat, {
        text: '⛔ This command is restricted to the bot owner.'
      }, { quoted: msg });
    }

    if (!fs.existsSync(path.join(ROOT, '.git'))) {
      return sock.sendMessage(chat, {
        text: '*UPDATE NOT AVAILABLE ON THIS DEPLOYMENT*\n\nThis running copy has no Git repository. The host likely deploys a built release or immutable image. Update the connected GitHub repository, then trigger a redeploy from your hosting dashboard. No files were changed.'
      }, { quoted: msg });
    }

    try {
      await sock.sendMessage(chat, {
        text: '🔎 Checking GitHub for BELTAH-MD updates...'
      }, { quoted: msg });

      const status = await run('git', ['status', '--porcelain'], 30000);
      if (status.stdout.trim()) {
        return sock.sendMessage(chat, {
          text: '⚠️ Update cancelled: this installation has local file changes. I will not overwrite them. Commit or back up those changes, then run .update again.'
        }, { quoted: msg });
      }

      const branchResult = await run('git', ['branch', '--show-current'], 30000);
      const branch = branchResult.stdout.trim() || 'main';

      await run('git', ['fetch', '--quiet', 'origin', branch], 90000);
      const counts = await run('git', ['rev-list', '--left-right', '--count', 'HEAD...origin/' + branch], 30000);
      const [, behindText] = counts.stdout.trim().split(/\s+/);
      const behind = Number(behindText || 0);

      if (!Number.isFinite(behind)) throw new Error('Could not read GitHub commit status.');

      if (behind === 0) {
        return sock.sendMessage(chat, {
          text: '✅ BELTAH-MD is already up to date. No restart is needed.'
        }, { quoted: msg });
      }

      const previousCommit = (await run('git', ['rev-parse', 'HEAD'], 30000)).stdout.trim();
      await run('git', ['pull', '--ff-only', 'origin', branch], 90000);

      try {
        await run('npm', ['install', '--omit=dev', '--no-audit', '--no-fund'], 180000);
        await run('npm', ['run', 'check'], 90000);
      } catch (installError) {
        let rollbackMessage = 'Rollback could not be completed automatically. Check the host logs before restarting.';
        try {
          await run('git', ['reset', '--hard', previousCommit], 30000);
          await run('npm', ['install', '--omit=dev', '--no-audit', '--no-fund'], 180000);
          rollbackMessage = 'The previous working source version was restored.';
        } catch (rollbackError) {
          rollbackMessage += ' Rollback error: ' + String(rollbackError.message || rollbackError).slice(0, 250);
        }
        return sock.sendMessage(chat, {
          text: '⚠️ Update validation failed. ' + rollbackMessage +
            '\n\nUpdate error: ' + String(installError.message || installError).slice(0, 350)
        }, { quoted: msg });
      }

      const manager = process.env.pm_id !== undefined || process.env.PM2_HOME ||
        process.env.DYNO || process.env.RENDER || process.env.KOYEB_APP_NAME ||
        process.env.REPL_ID || process.env.RAILWAY_ENVIRONMENT ||
        process.env.FLY_APP_NAME || process.env.SUPERVISOR_ENABLED;

      await sock.sendMessage(chat, {
        text: '✅ *BELTAH-MD UPDATE INSTALLED*\n\n' +
          'New GitHub commits: ' + behind + '\n' +
          'Branch: ' + branch + '\n' +
          'Dependencies: installed\n' +
          'Syntax check: passed\n\n' +
          (manager
            ? '♻️ Restarting the bot process so the new code loads. Your local session/data folders are left untouched.'
            : '⚠️ No process supervisor was detected. The new files are installed, but this terminal-run process must be restarted manually with npm start or your process manager.')
      }, { quoted: msg });

      if (manager) {
        setTimeout(() => process.exit(1), 2500);
      }
    } catch (error) {
      console.error('BELTAH updater error:', error);
      await sock.sendMessage(chat, {
        text: '❌ Update failed safely. Check that this host has Git, network access to GitHub, and write permission for the project folder.\n\nError: ' +
          String(error.message || error).slice(0, 500)
      }, { quoted: msg });
    }
  }
};
