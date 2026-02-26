import express from 'express';
import cors from 'cors';
import { config } from './config';
import apiRoutes from './routes/api';
import { startBot } from './bot/telegram';

const app = express();

// --- CORS ---
const allowedOrigins = [
  config.frontendUrl,
  'http://localhost:3000',
  'http://localhost:5173',
];

app.use(
  cors({
    origin: (origin, callback) => {
      // Autoriser les requetes sans origin (curl, Postman, etc.)
      if (!origin) return callback(null, true);
      if (
        allowedOrigins.includes(origin) ||
        config.nodeEnv === 'development'
      ) {
        return callback(null, true);
      }
      callback(new Error(`Origin ${origin} non autorisee par CORS`));
    },
    methods: ['GET', 'POST'],
    allowedHeaders: ['Content-Type', 'Authorization'],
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
      'POST /api/preview',
      'POST /api/generate',
      'GET /api/status/:requestId',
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
