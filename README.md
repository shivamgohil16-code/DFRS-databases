# DFRS Discord OAuth2 & Role Sync Server

Connects your DFRS Personnel & Quota Database to **Login with Discord** and automatically assigns each member's **rank, unit, qualifications, and LOA** directly from their roles in your DFRS Discord server.

## Setup Steps
1. **Discord Developer Portal:**
   - Create an application → **OAuth2 → Redirects**: add `https://your-service.onrender.com/auth/discord/callback`.
   - Under **Bot**, copy your **Bot Token** and invite the bot to your DFRS Discord server (with **Server Members Intent** enabled).
2. **Edit `roleMap.json`:**
   - Replace the placeholder `ROLE_ID_*` keys with your real Discord Role IDs (in Discord: Server Settings → Roles → Right-click → Copy Role ID) and put your Discord User ID in `ownerDiscordIds`.
3. **Copy your `index.html` into `public/index.html`:**
   - Add a **Login with Discord** link pointing to `/auth/discord`, and on load call `fetch('/api/me')` to sign the user in automatically with their Discord-mapped rank, unit, and qualifications.
4. **Deploy on Render:**
   - Set environment variables: `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_BOT_TOKEN`, `DISCORD_GUILD_ID`, `DISCORD_REDIRECT_URI`, `FIREBASE_DB_URL`, and `SESSION_SECRET`.
   - Build command: `npm install` · Start command: `npm start`.
