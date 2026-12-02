import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import db from './db.js';
import authRoutes from './routes/auth.js';
import gameRoutes from './routes/game.js';
import saveRoutes from './routes/save.js'; 
import adsRoutes from './routes/ads.js';
import { cacheFor } from './middleware/cache.js';

const app = express();
app.use(cors());
app.use(express.json());

const VALID_STAGES = new Set(['easy', 'medium', 'hard', 'pro']);

const dailyLeaderboardStmt = db.prepare(`
  SELECT player_name, score, level_reached, played_at
  FROM play_history
  WHERE stage = ?
    AND date(played_at, '+3 hours') = date('now', '+3 hours')
  ORDER BY score DESC
  LIMIT 20
`);

const cleanupSessionsStmt = db.prepare(
  `DELETE FROM sessions WHERE expires_at < datetime('now')`
);
const cleanupTokensStmt = db.prepare(
  `DELETE FROM refresh_tokens WHERE expires_at < datetime('now')`
);

app.get('/', (req, res) => {
  res.json({
    ok: true,
    app: 'BlockFall V1 Final + Ads + offline',
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/game', gameRoutes);
app.use('/api/save', saveRoutes);
app.use('/api/ads', adsRoutes);

app.get('/api/leaderboard/:stage', cacheFor(30), (req, res) => {
  const { stage } = req.params;
  if (!VALID_STAGES.has(stage)) {
    return res.status(400).json({ error: 'Invalid stage' });
  }

  const rows = dailyLeaderboardStmt.all(stage);
  res.json(rows);
});

setInterval(() => {
  cleanupSessionsStmt.run();
  cleanupTokensStmt.run();
}, 60 * 60 * 1000).unref();

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`V1 Final on ${PORT}`));
