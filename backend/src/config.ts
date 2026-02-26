import dotenv from 'dotenv';
dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || '4000', 10),
  falKey: process.env.FAL_KEY || '',
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN || '',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
  nodeEnv: process.env.NODE_ENV || 'development',
};

// Validation au demarrage
const required = ['FAL_KEY'] as const;
for (const key of required) {
  if (!process.env[key]) {
    console.warn(`[Config] ATTENTION: Variable d'environnement ${key} manquante`);
  }
}

if (!process.env.TELEGRAM_BOT_TOKEN) {
  console.warn('[Config] TELEGRAM_BOT_TOKEN non defini - le bot Telegram sera desactive.');
}
