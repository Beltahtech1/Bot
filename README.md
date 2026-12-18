# BELTAH-MD — WhatsApp Automation Platform

<div align="center">

![BELTAH-MD](https://files.catbox.moe/9l9k6x.jpg)

**A self-hosted, multi-device WhatsApp automation bot engineered for reliable operation on your own Linux VPS.**

BELTAH-MD combines a modular command system, WhatsApp device pairing, group administration, status automation and persistent local session storage in one Node.js application.

[Features](#features) · [VPS installation](#vps-installation) · [Configuration](#configuration) · [Pairing](#pairing-and-dashboard) · [Security](#security-and-session-storage)

</div>

---

## Overview

BELTAH-MD is a Node.js WhatsApp automation project powered by the Baileys multi-device library. It is designed to run continuously on a Linux VPS under PM2 or systemd, with session files stored locally on persistent disk. The included Express server provides the pairing portal, dashboard page and health endpoints.

The project is intended for personal and authorized account automation. WhatsApp Web integrations are unofficial and can be affected by upstream protocol changes or WhatsApp account restrictions.

## Features

- **Multi-device pairing:** connect a WhatsApp account using a pairing code or QR code.
- **Persistent sessions:** store Baileys authentication data on the VPS filesystem.
- **Modular commands:** load bot commands from the `plugins/` directory.
- **Group administration:** moderation and group-management command set.
- **Status automation:** optional status viewing and reactions.
- **Welcome and goodbye messages:** configurable group participant notifications.
- **Utility commands:** media, search, information and productivity tools supplied by the plugins.
- **Web interface:** built-in pairing page, dashboard page and service health endpoints.
- **Process supervision:** production-ready PM2 and systemd deployment options.

## Technology

- Node.js 20+
- Express
- Baileys (WhatsApp multi-device connectivity)
- PM2 or systemd for process supervision
- Ubuntu 22.04 / 24.04 or another supported Linux distribution

## VPS installation

### 1. Prepare your server

Connect to an Ubuntu VPS with a user that has sudo privileges. Install Git, Node.js 20 or newer and PM2.

```bash
sudo apt update
sudo apt install -y git curl ca-certificates
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
sudo npm install -g pm2
node --version
npm --version
```

### 2. Download the project

```bash
git clone https://github.com/Beltahtech1/Mini-Beltah-Md.git
cd Mini-Beltah-Md
npm install --omit=dev
```

### 3. Configure the environment

```bash
cp .env.example .env
nano .env
```

Set your owner number and adjust the bot options. Keep the number in international format using digits only. Do not publish your `.env` file or WhatsApp session files.

### 4. Start BELTAH-MD with PM2

```bash
pm2 start ecosystem.config.js
pm2 save
pm2 startup
```

Run the command printed by `pm2 startup` with sudo, then save the process list again:

```bash
pm2 save
pm2 status
pm2 logs beltah-md
```

The included `ecosystem.config.js` runs the Express service and bot in one persistent Node.js process. It uses the VPS filesystem for session storage.

### 5. Open the pairing portal

Open:

```
http://YOUR_VPS_IP:8000/pair
```

Enter your WhatsApp number in international format, then choose pairing code or QR. Complete device linking in WhatsApp on your phone. Once connected, keep the VPS process running.

### 6. Configure HTTPS and a domain (recommended)

Point your domain's DNS A record to the VPS public IP. Put Nginx or Caddy in front of the Node.js service and enable HTTPS before exposing the pairing portal publicly. Restrict access to administrative endpoints with firewall rules and authentication appropriate to your deployment.

## Docker deployment

The repository includes a Dockerfile and Compose configuration. On a VPS with Docker Engine and the Compose plugin installed:

```bash
cp .env.example .env
nano .env
docker compose up -d --build
docker compose logs -f beltah-md
```

The Compose setup maps the session and database directories to the host so WhatsApp authentication data survives container recreation. Back up these directories securely.

## Configuration

Copy `.env.example` to `.env`. Common settings:

| Variable | Purpose |
|---|---|
| `PORT` | HTTP port (default: 8000) |
| `NODE_ENV` | Set to `production` on the VPS |
| `SESSION_BASE_PATH` | Persistent directory for WhatsApp session files |
| `OWNER_NUMBER` | Bot owner's WhatsApp number in international digits |
| `PREFIX` | Command prefix (default: `.`) |
| `WELCOME` | Enable group welcome messages |
| `AUTO_VIEW_STATUS` | Enable status viewing automation |
| `AUTO_LIKE_STATUS` | Enable status reactions |
| `AUTO_RECORDING` | Enable recording presence |
| `AUTO_TYPING` | Enable typing presence |
| `GROUP_INVITE_LINK` | Optional group invite link |
| `CHANNEL_LINK` | Optional channel link |
| `GITHUB_TOKEN`, `OWNER`, `REPO` | Optional GitHub integration settings; not required for local VPS session storage |
| `GIST_URL` | Optional update feed URL; leave blank to disable |

Keep optional automation disabled unless you explicitly want it enabled.

## Pairing and dashboard

The Express server exposes:

| Path | Description |
|---|---|
| `/` | BELTAH-MD dashboard |
| `/pair` | WhatsApp pairing portal |
| `/health` | Service health and uptime |
| `/ping` | Simple service ping |
| `/code/ping` | Bot API ping |
| `/code/active` | Active bot session information |
| `/code/?number=2547XXXXXXXX` | Request a pairing code |
| `/code/qr?number=2547XXXXXXXX` | Request QR pairing |
| `/code/qr/status?number=2547XXXXXXXX` | Check QR pairing status |

The pairing page is served by the VPS itself. A separate Vercel or Render deployment is not required for the bot or pairing portal.

## Useful operations

```bash
pm2 status
pm2 logs beltah-md
pm2 restart beltah-md
pm2 stop beltah-md
pm2 save
curl http://127.0.0.1:8000/health
```

After pulling code updates:

```bash
git pull
npm install --omit=dev
pm2 restart beltah-md
```

## Session backup and security

- Treat the `session/` directory as highly sensitive: anyone with its contents may be able to access the linked WhatsApp account.
- Never commit `.env`, pairing codes, QR payloads or session files.
- Keep the VPS operating system and Node.js dependencies updated.
- Use SSH keys, disable password-based root login where practical, and enable a firewall.
- Use HTTPS when accessing the pairing portal remotely.
- Back up session data to a private, encrypted location. Do not use a public Git repository for authentication files.
- Only pair accounts you own or are authorized to administer.

## Project structure

```
.
├── index.js                 # Bot engine and API routes
├── lib/
│   ├── connection.js        # Express server
│   ├── pair.html            # WhatsApp pairing portal
│   ├── main.html            # Dashboard
│   └── database.js          # Database helpers
├── plugins/                 # Modular bot commands
├── events/                  # WhatsApp event handlers
├── middleware/              # Middleware modules
├── session/                 # Local WhatsApp authentication data
├── ecosystem.config.js      # PM2 process configuration
├── Dockerfile
├── docker-compose.yml
└── .env.example
```

## Development checks

```bash
npm install
npm run check
```

## License and acknowledgements

This project is distributed under the MIT License. It uses the Baileys library, Express and other open-source packages; see `package.json` and `LICENSE` for details.

---

<div align="center">

**BELTAH-MD**  
*Reliable WhatsApp automation. Self-hosted. Under your control.*

Maintained by **Beltah Tech**.

</div>
