import { Telegraf } from 'telegraf';
import { message } from 'telegraf/filters';
import { config } from '../config';
import {
  generateProductVideo,
  generateImage,
  uploadImageToFal,
  generateTTS,
} from '../services/falService';
import { getCredits, deductCredits, COSTS, PACKS } from '../services/credits';
import { ProductRequest } from '../types';

let bot: Telegraf | null = null;

/**
 * /start - Message de bienvenue
 */
function setupCommands(b: Telegraf): void {
  b.start((ctx) => {
    const userId = ctx.from.id.toString();
    const credits = getCredits(userId);
    ctx.reply(
      `🎬 *Bienvenue sur Animateur de Photos Produit Pro !*\n\n` +
        `Je transforme vos photos de produits en vidéos et images publicitaires grâce à l'IA.\n\n` +
        `💰 Vous avez *${credits} crédits* (offerts)\n\n` +
        `*Comment utiliser :*\n` +
        `📹 *Vidéo* (${COSTS.video} crédits) : Envoyez une photo avec légende\n` +
        `🖼️ *Image* : Tapez /image NomProduit | Message\n\n` +
        `*Format légende vidéo :*\n` +
        `\`NomProduit | Message publicitaire\`\n\n` +
        `*Exemple :*\n` +
        `📸 Photo + légende : \`Sneakers Air Max | -30% cette semaine\`\n\n` +
        `*Commandes :*\n` +
        `/start - Ce message\n` +
        `/help - Aide détaillée\n` +
        `/credits - Voir mes crédits\n` +
        `/image - Générer une image publicitaire`,
      { parse_mode: 'Markdown' }
    );
  });

  b.help((ctx) => {
    ctx.reply(
      `📖 *GUIDE D'UTILISATION COMPLET*\n\n` +
        `*📹 VIDÉO (${COSTS.video} crédits) :*\n` +
        `Envoyez une photo avec une légende.\n\n` +
        `*Format basique :*\n` +
        `\`NomProduit | Message publicitaire\`\n\n` +
        `*Format avancé (options) :*\n` +
        `\`NomProduit | Message | style=xxx | ambiance=xxx | duree=xx\`\n\n` +
        `*🖼️ IMAGE (${COSTS.image} crédit) :*\n` +
        `/image NomProduit | Message | ambiance=xxx\n\n` +
        `*🎥 Styles vidéo :*\n` +
        `• \`rotation-360\` - Rotation élégante (défaut)\n` +
        `• \`action\` - Produit en mouvement\n` +
        `• \`unboxing\` - Révélation dramatique\n` +
        `• \`before-after\` - Avant / Après\n\n` +
        `*🎵 Ambiances :*\n` +
        `• \`corporate\` - Professionnel (défaut)\n` +
        `• \`energetic\` - Dynamique et fun\n` +
        `• \`luxury\` - Luxe et élégant\n` +
        `• \`none\` - Pas de son\n\n` +
        `*⏱️ Durées :* 5, 8, ou 15 secondes\n\n` +
        `*💰 Packs de crédits :*\n` +
        PACKS.map((p) => `• ${p.name} : ${p.credits} crédits → ${p.price} XOF`).join('\n') +
        `\n\n_(Achat de crédits via la webapp)_`,
      { parse_mode: 'Markdown' }
    );
  });

  // Commande /credits
  b.command('credits', (ctx) => {
    const userId = ctx.from.id.toString();
    const credits = getCredits(userId);
    ctx.reply(
      `💰 *Vos crédits : ${credits}*\n\n` +
        `Coûts :\n` +
        `• 📹 Vidéo : ${COSTS.video} crédits\n` +
        `• 🖼️ Image : ${COSTS.image} crédit\n\n` +
        `Pour acheter des crédits, utilisez la webapp.`,
      { parse_mode: 'Markdown' }
    );
  });

  // Commande /image
  b.command('image', async (ctx) => {
    const userId = ctx.from.id.toString();
    const text = ctx.message.text.replace(/^\/image\s*/, '').trim();

    if (!text) {
      await ctx.reply(
        `🖼️ *Générer une image publicitaire*\n\n` +
          `Format : /image NomProduit | Message publicitaire\n\n` +
          `Exemple : /image iPhone 16 | Le futur est là`,
        { parse_mode: 'Markdown' }
      );
      return;
    }

    // Vérifier les crédits
    const credits = getCredits(userId);
    if (credits < COSTS.image) {
      await ctx.reply(
        `❌ *Crédits insuffisants*\n\n` +
          `Vous avez ${credits} crédits, il faut ${COSTS.image} crédit pour une image.\n` +
          `Achetez des crédits via la webapp.`,
        { parse_mode: 'Markdown' }
      );
      return;
    }

    const parsed = parseCaptionToRequest(text);
    if (!parsed.name) {
      await ctx.reply(`⚠️ Format : /image NomProduit | Message publicitaire`);
      return;
    }

    await ctx.reply(
      `🖼️ *Génération d'image pour "${parsed.name}"*\n\n` +
        `🎨 Ambiance : ${parsed.ambiance}\n` +
        `⏳ Cela peut prendre 30 secondes à 1 minute...`,
      { parse_mode: 'Markdown' }
    );

    try {
      // Déduire les crédits AVANT la génération
      deductCredits(userId, COSTS.image);

      const { imageUrl } = await generateImage(parsed);

      await ctx.replyWithPhoto(
        { url: imageUrl },
        {
          caption: `✅ Image publicitaire pour *"${parsed.name}"* !\n\n💡 _${parsed.message}_\n\n💰 Crédits restants : ${getCredits(userId)}`,
          parse_mode: 'Markdown',
        }
      );
    } catch (error: any) {
      // Rembourser les crédits en cas d'erreur
      const { addCredits } = require('../services/credits');
      addCredits(userId, COSTS.image);
      console.error('[Bot] Erreur génération image:', error);
      await ctx.reply(
        `❌ Erreur lors de la génération de l'image. Crédits remboursés.\n${error.message || ''}`
      );
    }
  });
}

/**
 * Parse la légende en ProductRequest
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

  // Parser les options avancées (parties 2+)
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
 * Handler principal : réception de photo → génération vidéo
 */
function setupPhotoHandler(b: Telegraf): void {
  b.on(message('photo'), async (ctx) => {
    try {
      const userId = ctx.from.id.toString();

      // 1. Extraire la photo (plus grande résolution)
      const photos = ctx.message.photo;
      const largestPhoto = photos[photos.length - 1];

      // 2. Parser la légende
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

      // 3. Vérifier les crédits
      const credits = getCredits(userId);
      if (credits < COSTS.video) {
        await ctx.reply(
          `❌ *Crédits insuffisants*\n\n` +
            `Vous avez ${credits} crédits, il faut ${COSTS.video} crédits pour une vidéo.\n` +
            `Achetez des crédits via la webapp.`,
          { parse_mode: 'Markdown' }
        );
        return;
      }

      await ctx.reply(
        `🎬 *Génération vidéo pour "${parsed.name}"*\n\n` +
          `📋 Style : ${parsed.videoType}\n` +
          `🎵 Ambiance : ${parsed.ambiance}\n` +
          `⏱️ Durée : ${parsed.duration}s\n` +
          `💰 Coût : ${COSTS.video} crédits\n\n` +
          `⏳ Cela peut prendre 1 à 3 minutes...`,
        { parse_mode: 'Markdown' }
      );

      // 4. Déduire les crédits AVANT la génération
      deductCredits(userId, COSTS.video);

      // 5. Télécharger la photo depuis Telegram
      const fileLink = await ctx.telegram.getFileLink(largestPhoto.file_id);
      const response = await fetch(fileLink.href);
      const buffer = Buffer.from(await response.arrayBuffer());

      // 6. Convertir en data URL
      const imageDataUrl = await uploadImageToFal(buffer, 'image/jpeg');

      // 7. Lancer génération vidéo + TTS en parallèle
      // fal.subscribe gère le polling automatiquement
      const [videoResult, audioUrl] = await Promise.all([
        generateProductVideo(parsed, imageDataUrl),
        generateTTS(parsed.name, parsed.message, parsed.ambiance),
      ]);

      // 8. Envoyer la vidéo
      try {
        await ctx.replyWithVideo(
          { url: videoResult.videoUrl },
          {
            caption:
              `✅ Vidéo pour *"${parsed.name}"* prête !\n\n` +
              `💡 _${parsed.message}_\n` +
              `💰 Crédits restants : ${getCredits(userId)}`,
            parse_mode: 'Markdown',
          }
        );
      } catch (sendErr) {
        // Si l'envoi en tant que vidéo échoue, envoyer le lien
        await ctx.reply(
          `✅ Vidéo prête ! Téléchargez-la ici :\n${videoResult.videoUrl}\n\n💰 Crédits restants : ${getCredits(userId)}`
        );
      }

      // 9. Envoyer l'audio si disponible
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
    } catch (error: any) {
      // Rembourser les crédits en cas d'erreur de génération
      const userId = ctx.from?.id?.toString();
      if (userId) {
        const { addCredits } = require('../services/credits');
        addCredits(userId, COSTS.video);
      }
      console.error('[Bot] Erreur traitement photo:', error);
      await ctx.reply(
        `❌ Erreur lors de la génération. Vos crédits ont été remboursés.\n${error.message || 'Veuillez réessayer.'}`
      );
    }
  });
}

/**
 * Handler pour les messages texte sans photo
 */
function setupTextHandler(b: Telegraf): void {
  b.on(message('text'), (ctx) => {
    // Ignorer les commandes (déjà gérées)
    if (ctx.message.text.startsWith('/')) return;

    ctx.reply(
      `📸 Envoyez-moi une *photo de produit* avec une légende pour créer une vidéo !\n\n` +
        `Ou tapez /image pour générer une image publicitaire.\n\n` +
        `Format : \`NomProduit | Message publicitaire\`\n\n` +
        `Tapez /help pour plus d'informations.`,
      { parse_mode: 'Markdown' }
    );
  });
}

/**
 * Démarre le bot Telegram
 */
export function startBot(): void {
  if (!config.telegramBotToken) {
    console.warn('[Bot] TELEGRAM_BOT_TOKEN non défini, bot désactivé.');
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
      console.log('[Bot] Bot Telegram démarré avec succès (mode polling).');
    })
    .catch((err) => {
      console.error('[Bot] Échec du démarrage:', err);
    });

  // Arrêt propre
  process.once('SIGINT', () => bot?.stop('SIGINT'));
  process.once('SIGTERM', () => bot?.stop('SIGTERM'));
}

export default bot;
