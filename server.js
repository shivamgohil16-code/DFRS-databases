const express = require('express');
const session = require('express-session');
const crypto = require('crypto');
const path = require('path');
const roleMap = require('./roleMap.json');

const app = express();
const PORT = process.env.PORT || 3000;

const CLIENT_ID = process.env.DISCORD_CLIENT_ID;
const CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET;
const BOT_TOKEN = process.env.DISCORD_BOT_TOKEN;
const GUILD_ID = process.env.DISCORD_GUILD_ID;
const REDIRECT_URI = process.env.DISCORD_REDIRECT_URI;
const FIREBASE_DB_URL = (process.env.FIREBASE_DB_URL || 'https://dfrs-database-default-rtdb.asia-southeast1.firebasedatabase.app').replace(/\/+$/, '');

app.set('trust proxy', 1);
app.use(express.json());
app.use(session({
  secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production'
  }
}));

function mapDiscordRolesToDfrs(member, user) {
  const discordRoles = Array.isArray(member.roles) ? member.roles : [];
  let bestRank = null;

  for (const roleId of discordRoles) {
    const mapped = roleMap.ranks[roleId];
    if (mapped && (!bestRank || mapped.level > bestRank.level)) {
      bestRank = mapped;
    }
  }

  if (!bestRank) return null;

  let unitId = bestRank.unitId;
  for (const roleId of discordRoles) {
    if (roleMap.units[roleId]) {
      unitId = roleMap.units[roleId];
      break;
    }
  }

  const quals = [];
  for (const roleId of discordRoles) {
    if (roleMap.quals[roleId] && !quals.includes(roleMap.quals[roleId])) {
      quals.push(roleMap.quals[roleId]);
    }
  }

  const isOwner = Array.isArray(roleMap.ownerDiscordIds) && roleMap.ownerDiscordIds.includes(user.id);
  const displayName = member.nick || user.global_name || user.username;

  return {
    username: displayName,
    discordId: user.id,
    rank: isOwner ? 'Owner' : bestRank.rank,
    secondaryRank: isOwner ? bestRank.rank : null,
    unitId,
    role: bestRank.rank,
    quals,
    onLoa: roleMap.loaRoleId ? discordRoles.includes(roleMap.loaRoleId) : false
  };
}

async function syncUserToFirebase(dfrsUser) {
  const res = await fetch(`${FIREBASE_DB_URL}/dfrs/personnel.json`);
  const existing = res.ok ? await res.json() : [];
  const list = Array.isArray(existing) ? existing : [];
  const idx = list.findIndex(p => p.discordId === dfrsUser.discordId || p.username.toLowerCase() === dfrsUser.username.toLowerCase());
  if (idx >= 0) {
    list[idx] = { ...list[idx], ...dfrsUser };
  } else {
    list.push(dfrsUser);
  }
  await fetch(`${FIREBASE_DB_URL}/dfrs.json`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ personnel: list, updatedAt: new Date().toISOString() })
  });
}

app.get('/auth/discord', (req, res) => {
  if (!CLIENT_ID || !REDIRECT_URI) {
    return res.status(500).send('Discord OAuth2 environment variables are not configured.');
  }
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    response_type: 'code',
    scope: 'identify guilds.members.read'
  });
  res.redirect(`https://discord.com/api/oauth2/authorize?${params.toString()}`);
});

app.get('/auth/discord/callback', async (req, res) => {
  try {
    const code = req.query.code;
    if (!code) return res.status(400).send('Missing OAuth2 code.');

    const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        grant_type: 'authorization_code',
        code,
        redirect_uri: REDIRECT_URI
      })
    });
    const tokenData = await tokenRes.json();
    if (!tokenData.access_token) return res.status(401).send('Failed to authenticate with Discord.');

    const userRes = await fetch('https://discord.com/api/v10/users/@me', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` }
    });
    const discordUser = await userRes.json();

    const memberRes = await fetch(`https://discord.com/api/v10/guilds/${GUILD_ID}/members/${discordUser.id}`, {
      headers: { Authorization: `Bot ${BOT_TOKEN}` }
    });
    if (!memberRes.ok) {
      return res.status(403).send('Access denied: You must be a member of the DFRS Discord server.');
    }
    const guildMember = await memberRes.json();

    const mapped = mapDiscordRolesToDfrs(guildMember, discordUser);
    if (!mapped) {
      return res.status(403).send('Access denied: You do not hold a recognized DFRS rank role in the Discord server.');
    }

    await syncUserToFirebase(mapped);
    req.session.user = mapped;
    res.redirect('/');
  } catch (err) {
    res.status(500).send('Discord login error: ' + err.message);
  }
});

app.get('/api/me', (req, res) => {
  if (!req.session.user) return res.status(401).json({ error: 'Not signed in' });
  res.json({ user: req.session.user });
});

app.post('/auth/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.use(express.static(path.join(__dirname, 'public')));

app.listen(PORT, () => console.log(`DFRS Discord Auth Server listening on port ${PORT}`));
