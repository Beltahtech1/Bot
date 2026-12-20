# BELTAH-MD

<div align="center">

<img src="https://files.catbox.moe/9l9k6x.jpg" alt="BELTAH-MD logo" width="112" />

### Multi-device WhatsApp automation, ready for self-hosting

BELTAH-MD is a Node.js WhatsApp automation bot powered by Baileys and Express. It includes QR and pairing-code login, modular commands, group tools, status automation and a web pairing portal.

[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

### Deploy / Host

[![Deploy to Heroku](https://www.herokucdn.com/deploy/button.svg)](https://www.heroku.com/deploy?template=https://github.com/Beltahtech1/Bot)
[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Beltahtech1/Bot)
[![Deploy to Koyeb](https://www.koyeb.com/static/images/deploy/button.svg)](https://app.koyeb.com/deploy?type=git&builder=dockerfile&repository=github.com/Beltahtech1/Bot&branch=main&name=beltah-md)
[![Open in Replit](https://img.shields.io/badge/Open%20in-Replit-f26207?logo=replit&logoColor=white)](https://replit.com/github/Beltahtech1/Bot)
[![Private VPS](https://img.shields.io/badge/Host-Private%20VPS-222222?logo=linux&logoColor=white)](#vps)

</div>

---

## Features

- WhatsApp multi-device connection with pairing code or QR.
- Modular commands loaded from `plugins/`.
- Group administration, welcome messages and optional status automation.
- Express pairing portal, dashboard and health endpoint.
- Docker and PM2 support.
- Configurable persistent storage for WhatsApp sessions and bot data.

## Quick start

**Requirements:** Node.js 20 or newer.

```bash
git clone https://github.com/Beltahtech1/Bot.git
cd Bot
npm install
cp .env.example .env
```

Edit `.env` and set `OWNER_NUMBER` in international digits, then run:

```bash
npm start
```

Open `http://localhost:8000/pair` to connect your WhatsApp account.

## Import a BELTAH-MD session

1. Generate a session at your deployed **BELTAH-MD Sessions** portal.
2. Copy the complete session ID.
3. Stop the bot and add it to the bot's `.env` file as `SESSION_ID=your_session_id`.
4. Confirm `SESSION_BASE_PATH` points to persistent storage, then start the bot.

The bot imports the session bundle into its multi-file Baileys authentication directory on startup. Both long and short session IDs use the `BELTAH~` prefix and the ZIP-compatible gzip+Base64 format. Long IDs contain the full bundle and do not need API lookup. Short IDs contain a temporary MongoDB lookup token; set `SESSION_API_URL` to your Mini-session backend URL and `SESSION_API_KEY` to the backend access key, then import within 30 minutes. The bot resolves the short token to the same full bundle before importing and keeps its own persistent authentication files. Keep every session ID private. A new session ID replaces the imported authentication directory on the next startup.

## Hosting notes

| Platform | How to deploy | Important |
|---|---|---|
| **Heroku** | Use the button above. | Heroku dyno storage is temporary. Add external persistent storage before pairing; otherwise sessions can be lost on restart or redeploy. |
| **Render** | Use the button above and deploy the Blueprint. | The Blueprint uses a paid service with a persistent disk mounted at `/var/data`. |
| **Koyeb** | Use the Docker deploy button. | Attach a supported persistent volume and set `SESSION_BASE_PATH=/var/data/session` and `DATA_DIR=/var/data/data`. Volume availability depends on region and instance type. |
| **Replit** | Import with the button above. | Publish as a Reserved VM for an always-on process. Configure persistent storage for session and data directories before pairing. |
| **Private VPS** | Follow the guide below. | Recommended for full control over persistent storage and process supervision. |

**Important:** WhatsApp authentication files must live on persistent storage. Never pair an account on an ephemeral filesystem unless you accept losing the session when the host restarts.

## VPS

On Ubuntu 22.04/24.04:

```bash
sudo apt update
sudo apt install -y git curl
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
sudo npm install -g pm2

git clone https://github.com/Beltahtech1/Bot.git
cd Bot
npm install --omit=dev
cp .env.example .env
nano .env
pm2 start ecosystem.config.js
pm2 save
pm2 startup
```

Run the command printed by `pm2 startup`, then open `http://YOUR_SERVER_IP:8000/pair`. Use a domain with HTTPS (Nginx or Caddy recommended) before exposing the pairing portal publicly.

### Docker

```bash
cp .env.example .env
nano .env
docker compose up -d --build
docker compose logs -f beltah-md
```

## Configuration

Set values in `.env`:

| Variable | Purpose |
|---|---|
| `OWNER_NUMBER` | Owner's WhatsApp number, international digits only |
| `PORT` | Web server port (default `8000`) |
| `PREFIX` | Command prefix (default `.`) |
| `SESSION_BASE_PATH` | Persistent WhatsApp session directory |
| `DATA_DIR` | Persistent bot settings and command data directory |
| `WELCOME` | Enable group welcome messages |
| `AUTO_VIEW_STATUS` | Enable status viewing |
| `AUTO_LIKE_STATUS` | Enable status reactions |
| `AUTO_RECORDING` / `AUTO_TYPING` | Optional presence features |

## Admin API protection

The detailed `/code/active/details` and `/code/connect-all` endpoints are disabled unless `ADMIN_API_TOKEN` is configured. The public `/code/active` endpoint returns only aggregate counts and never exposes linked phone numbers. When enabled, send the token as an HTTP `Authorization: Bearer YOUR_TOKEN` header (or `X-Admin-Token`). Do not put the token in a URL or share it publicly. The public `/ping` and `/health` checks remain available.

## Security

- Never commit `.env`, WhatsApp session files, pairing codes or QR data.
- Back up `session/` and `data/` privately and securely.
- Restrict access to the pairing portal; use HTTPS when accessed remotely.
- Only connect WhatsApp accounts you own or are authorized to administer.

## License

MIT. Maintained by **Beltah Tech**.
