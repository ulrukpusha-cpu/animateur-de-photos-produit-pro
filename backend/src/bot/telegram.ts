import { Telegraf } from 'telegraf';
import { message } from 'telegraf/filters';
import { config } from '../config';
import {
  submitVideoGeneration,
  checkVideoStatus,
  uploadImageToFal,
  generateTTS,
} from '../services/falService';
import { ProductRequest } from '../types';

let bot: Telegraf | null = null;

/**
 * /start - Message de bienvenue
 */
function setupCommands(b: Telegraf): void {
  b.start((ctx) => {
    ctx.reply(
      `🎬 *Bienvenue sur Animateur de Photos Produit Pro !*\n\n` +
        `Je transforme vos photos de produits en vidéos publicitaires professionnelles grâce à l'IA.\n\n` +
        `*Comment utiliser :*\n` +
        `1️⃣ Envoyez-moi une photo de votre produit\n` +
        `2️⃣ Ajoutez en légende : \`NomProduit | Message publicitaire\`\n\n` +
        `*Exemple :*\n` +
        `📸 Photo + légende : \`Sneakers Air Max | -30% cette semaine\`\n\n` +
        `*Commandes :*\n` +
        `/start - Ce message\n` +
        `/help - Aide détaillée avec options avancées`,
      { parse_mode: 'Markdown' }
    );
  });

  b.help((ctx) => {
    ctx.reply(
      `📖 *GUIDE D'UTILISATION COMPLET*\n\n` +
        `*Format basique :*\n` +
        `\`NomProduit | Message publicitaire\`\n\n` +
        `*Format avancé (options) :*\n` +
        `\`NomProduit | Message | style=xxx | ambiance=xxx | duree=xx\`\n\n` +
        `*🎥 Styles disponibles :*\n` +
        `• \`rotation-360\` - Rotation élégante (défaut)\n` +
        `• \`action\` - Produit en mouvement\n` +
        `• \`unboxing\` - Révélation dramatique\n` +
        `• \`before-after\` - Avant / Après\n\n` +
        `*🎵 Ambiances sonores :*\n` +
        `• \`corporate\` - Professionnel (défaut)\n` +
        `• \`energetic\` - Dynamique et fun\n` +
        `• \`luxury\` - Luxe et élégant\n` +
        `• \`none\` - Pas de son\n\n` +
        `*⏱️ Durées :* 5, 8, ou 15 secondes\n\n` +
        `*Exemple complet :*\n` +
        `\`iPhone 16 Pro | Le futur est là | style=rotation-360 | ambiance=luxury | duree=8\``,
      { parse_mode: 'Markdown' }
    );
  });
}

/**
 * Parse la legende en ProductRequest
 * Format: NomProduit | Message | key=value | key=value
 */
function parseCaptionToRequest(caption: string): ProductRequest {
  const parts = caption.split('|').map((s) => s.trim());

  const request: ProductRequest = {
    name: parts[0] || '',
    message: parts[1] || '',
    videoType: 'rotation-360',
    ambiance: 'corporate',
    duration: '5',
  };

  // Parser les options avancees (parties 2+)
  for (let i = 2; i < parts.length; i++) {
    const match = parts[i].match(/^(\w+)=(.+)$/);
    if (!match) continue;

    const [, key, value] = match;
    if (
      key === 'style' &&
      ['rotation-360', 'action', 'unboxing', 'before-after'].includes(value)
    ) {
      request.videoType = value as ProductRequest['videoType'];
    }
    if (
      key === 'ambiance' &&
      ['corporate', 'energetic', 'luxury', 'none'].includes(value)
    ) {
      request.ambiance = value as ProductRequest['ambiance'];
    }
    if (key === 'duree' && ['5', '8', '15'].includes(value)) {
      request.duration = value as ProductRequest['duration'];
    }
  }

  return request;
}

/**
 * Handler principal : reception de photo
 */
function setupPhotoHandler(b: Telegraf): void {
  b.on(message('photo'), async (ctx) => {
    try {
      // 1. Extraire la photo (plus grande resolution)
      const photos = ctx.message.photo;
      const largestPhoto = photos[photos.length - 1];

      // 2. Parser la legende
      const caption = ctx.message.caption || '';
      const parsed = parseCaptionToRequest(caption);

      if (!parsed.name) {
        await ctx.reply(
          `⚠️ Ajoutez une légende à votre photo :\n\n` +
            `\`NomProduit | Message publicitaire\`\n\n` +
            `Exemple : \`Sneakers Air Max | -30% cette semaine\``,
          { parse_mode: 'Markdown' }
        );
        return;
      }

      await ctx.reply(
        `🎬 *Traitement en cours pour "${parsed.name}"*\n\n` +
          `📋 Style : ${parsed.videoType}\n` +
          `🎵 Ambiance : ${parsed.ambiance}\n` +
          `⏱️ Durée : ${parsed.duration}s\n\n` +
          `⏳ Cela peut prendre 1 à 3 minutes...`,
        { parse_mode: 'Markdown' }
      );

      // 3. Telecharger la photo depuis Telegram
      const fileLink = await ctx.telegram.getFileLink(largestPhoto.file_id);
      const response = await fetch(fileLink.href);
      const buffer = Buffer.from(await response.arrayBuffer());

      // 4. Convertir en data URL
      const imageDataUrl = await uploadImageToFal(buffer, 'image/jpeg');

      // 5. Lancer generation video + TTS en parallele
      const [requestId, audioUrl] = await Promise.all([
        submitVideoGeneration(parsed, imageDataUrl),
        generateTTS(parsed.name, parsed.message, parsed.ambiance),
      ]);

      await ctx.reply(
        `🚀 Génération lancée !\nJe vous enverrai la vidéo dès qu'elle sera prête...`
      );

      // 6. Polling du statut
      let attempts = 0;
      const maxAttempts = 72; // 6 minutes max (72 * 5s)
      let lastNotification = 0;

      const pollInterval = setInterval(async () => {
        attempts++;
        try {
          const status = await checkVideoStatus(requestId);

          if (status.status === 'COMPLETED' && status.videoUrl) {
            clearInterval(pollInterval);

            // Envoyer la video
            try {
              await ctx.replyWithVideo(
                { url: status.videoUrl },
                {
                  caption: `✅ Votre vidéo publicitaire pour *"${parsed.name}"* est prête !\n\n💡 _${parsed.message}_`,
                  parse_mode: 'Markdown',
                }
              );
            } catch (sendErr) {
              // Si l'envoi en tant que video echoue, envoyer le lien
              await ctx.reply(
                `✅ Vidéo prête ! Téléchargez-la ici :\n${status.videoUrl}`
              );
            }

            // Envoyer l'audio si disponible
            if (audioUrl) {
              try {
                await ctx.replyWithAudio(
                  { url: audioUrl },
                  { caption: '🎵 Voix-off générée' }
                );
              } catch {
                // Audio optionnel, ignorer l'erreur
              }
            }

            return;
          }

          if (status.status === 'FAILED') {
            clearInterval(pollInterval);
            await ctx.reply(
              `❌ Désolé, la génération a échoué. Veuillez réessayer avec une autre photo.`
            );
            return;
          }

          // Notification de progression toutes les 30 secondes
          if (attempts - lastNotification >= 6) {
            lastNotification = attempts;
            const elapsed = attempts * 5;
            await ctx.reply(
              `⏳ Toujours en cours... (${elapsed}s écoulées, statut: ${status.status})`
            );
          }

          if (attempts >= maxAttempts) {
            clearInterval(pollInterval);
            await ctx.reply(
              `⏰ La génération prend trop de temps. Veuillez réessayer plus tard.`
            );
          }
        } catch (error) {
          console.error('[Bot] Erreur polling:', error);
        }
      }, 5000);
    } catch (error: any) {
      console.error('[Bot] Erreur traitement photo:', error);
      await ctx.reply(
        `❌ Erreur : ${error.message || 'Une erreur est survenue. Veuillez réessayer.'}`
      );
    }
  });
}

/**
 * Handler pour les messages texte sans photo
 */
function setupTextHandler(b: Telegraf): void {
  b.on(message('text'), (ctx) => {
    // Ignorer les commandes (deja gerees)
    if (ctx.message.text.startsWith('/')) return;

    ctx.reply(
      `📸 Envoyez-moi une *photo de produit* avec une légende pour commencer !\n\n` +
        `Format : \`NomProduit | Message publicitaire\`\n\n` +
        `Tapez /help pour plus d'informations.`,
      { parse_mode: 'Markdown' }
    );
  });
}

/**
 * Demarre le bot Telegram
 */
export function startBot(): void {
  if (!config.telegramBotToken) {
    console.warn('[Bot] TELEGRAM_BOT_TOKEN non defini, bot desactive.');
    return;
  }

  bot = new Telegraf(config.telegramBotToken);

  setupCommands(bot);
  setupPhotoHandler(bot);
  setupTextHandler(bot);

  // Gestion des erreurs globales du bot
  bot.catch((err: any, ctx) => {
    console.error(`[Bot] Erreur pour ${ctx?.updateType}:`, err);
  });

  bot
    .launch()
    .then(() => {
      console.log('[Bot] Bot Telegram demarre avec succes (mode polling).');
    })
    .catch((err) => {
      console.error('[Bot] Echec du demarrage:', err);
    });

  // Arret propre
  process.once('SIGINT', () => bot?.stop('SIGINT'));
  process.once('SIGTERM', () => bot?.stop('SIGTERM'));
}

export default bot;
