import express from 'express';
import cors from 'cors';
import { config } from './config';
import apiRoutes from './routes/api';
import { startBot } from './bot/telegram';

const app = express();

// --- CORS ---
app.use(
  cors({
    origin: (origin, callback) => {
      // Autoriser les requetes sans origin (curl, Postman, etc.)
      if (!origin) return callback(null, true);

      const allowedOrigins = [
        config.frontendUrl,
        'http://localhost:3000',
        'http://localhost:5173',
      ].filter(Boolean);

      // Autoriser les origines listees + tout domaine vercel.app
      if (
        allowedOrigins.includes(origin) ||
        origin.endsWith('.vercel.app') ||
        config.nodeEnv === 'development'
      ) {
        return callback(null, true);
      }

      console.warn(`[CORS] Origin refusee: ${origin}`);
      callback(null, false);
    },
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  })
);

// --- Body parsing ---
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));

// --- Logging ---
app.use((req, _res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
});

// --- Routes API ---
app.use('/api', apiRoutes);

// --- Route racine ---
app.get('/', (_req, res) => {
  res.json({
    service: 'Animateur de Photos Produit Pro - Backend',
    version: '1.0.0',
    endpoints: [
      'POST /api/generate',
      'POST /api/generate-image',
      'GET /api/credits/:userId',
      'POST /api/buy-credits',
      'POST /api/verify-payment',
      'GET /api/health',
    ],
  });
});

// --- Demarrage ---
app.listen(config.port, () => {
  console.log(`[Server] Backend demarre sur le port ${config.port}`);
  console.log(`[Server] Frontend autorise depuis: ${config.frontendUrl}`);
  console.log(`[Server] Environnement: ${config.nodeEnv}`);

  // Demarrer le bot Telegram
  startBot();
});
