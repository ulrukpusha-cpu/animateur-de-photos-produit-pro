import { Telegraf } from 'telegraf';
import { message } from 'telegraf/filters';
import { config } from '../config';
import {
  generateProductVideo,
  generateImageFromPhoto,
  uploadImageToFal,
} from '../services/falService';
import { getCredits, deductCredits, addCredits, COSTS, PACKS } from '../services/credits';
import { ProductRequest } from '../types';

let bot: Telegraf | null = null;

function setupCommands(b: Telegraf): void {
  b.start((ctx) => {
    const userId = ctx.from.id.toString();
    const credits = getCredits(userId);
    ctx.reply(
      `*Bienvenue sur Animateur de Photos Produit Pro !*\n\n` +
        `Je transforme vos photos de produits en vidéos et images pub grâce à l'IA.\n\n` +
        `Vous avez *${credits} crédits* (offerts)\n\n` +
        `*Vidéo* (${COSTS.video} cr.) : Envoyez une photo avec légende\n` +
        `*Image* (${COSTS.image} cr.) : Envoyez une photo avec /image en légende\n\n` +
        `*Format légende vidéo :*\n` +
        `\`NomProduit | Message publicitaire\`\n\n` +
        `*Commandes :*\n` +
        `/credits - Voir mes crédits\n` +
        `/help - Aide détaillée`,
      { parse_mode: 'Markdown' }
    );
  });

  b.help((ctx) => {
    ctx.reply(
      `*GUIDE D'UTILISATION*\n\n` +
        `*Vidéo (${COSTS.video} crédits) :*\n` +
        `Envoyez une photo avec légende :\n` +
        `\`NomProduit | Message | style=xxx | ambiance=xxx | duree=xx\`\n\n` +
        `*Image (${COSTS.image} crédit) :*\n` +
        `Envoyez une photo avec légende commençant par /image :\n` +
        `\`/image NomProduit | Message | ambiance=xxx\`\n\n` +
        `*Styles vidéo :* rotation-360, action, unboxing, before-after\n` +
        `*Ambiances :* corporate, energetic, luxury, none\n` +
        `*Durées :* 5, 10, 15 secondes\n\n` +
        `*Packs de crédits :*\n` +
        PACKS.map((p) => `${p.name} : ${p.credits} cr. → ${p.price} XOF`).join('\n') +
        `\n_(Achat via la webapp)_`,
      { parse_mode: 'Markdown' }
    );
  });

  b.command('credits', (ctx) => {
    const userId = ctx.from.id.toString();
    const credits = getCredits(userId);
    ctx.reply(
      `*Vos crédits : ${credits}*\n\n` +
        `Vidéo : ${COSTS.video} cr. | Image : ${COSTS.image} cr.\n` +
        `Achetez des crédits via la webapp.`,
      { parse_mode: 'Markdown' }
    );
  });
}

function parseCaptionToRequest(caption: string): ProductRequest {
  const parts = caption.split('|').map((s) => s.trim());

  const request: ProductRequest = {
    name: parts[0] || '',
    message: parts[1] || '',
    videoType: 'rotation-360',
    ambiance: 'corporate',
    duration: '5',
  };

  for (let i = 2; i < parts.length; i++) {
    const match = parts[i].match(/^(\w+)=(.+)$/);
    if (!match) continue;
    const [, key, value] = match;
    if (key === 'style' && ['rotation-360', 'action', 'unboxing', 'before-after'].includes(value)) {
      request.videoType = value as ProductRequest['videoType'];
    }
    if (key === 'ambiance' && ['corporate', 'energetic', 'luxury', 'none'].includes(value)) {
      request.ambiance = value as ProductRequest['ambiance'];
    }
    if (key === 'duree' && ['5', '10', '15'].includes(value)) {
      request.duration = value as ProductRequest['duration'];
    }
  }

  return request;
}

function setupPhotoHandler(b: Telegraf): void {
  b.on(message('photo'), async (ctx) => {
    try {
      const userId = ctx.from.id.toString();
      const photos = ctx.message.photo;
      const largestPhoto = photos[photos.length - 1];
      const caption = ctx.message.caption || '';

      // Déterminer si c'est une demande d'image ou de vidéo
      const isImageRequest = caption.toLowerCase().startsWith('/image');
      const cleanCaption = isImageRequest ? caption.replace(/^\/image\s*/i, '') : caption;

      const parsed = parseCaptionToRequest(cleanCaption);

      if (!parsed.name) {
        await ctx.reply(
          `Ajoutez une légende :\n\n` +
            `*Vidéo :* \`NomProduit | Message\`\n` +
            `*Image :* \`/image NomProduit | Message\``,
          { parse_mode: 'Markdown' }
        );
        return;
      }

      const cost = isImageRequest ? COSTS.image : COSTS.video;
      const credits = getCredits(userId);

      if (credits < cost) {
        await ctx.reply(
          `*Crédits insuffisants*\n` +
            `Vous avez ${credits} cr., il faut ${cost} cr.\n` +
            `Achetez des crédits via la webapp.`,
          { parse_mode: 'Markdown' }
        );
        return;
      }

      const type = isImageRequest ? 'Image' : 'Vidéo';
      await ctx.reply(
        `*${type} pour "${parsed.name}"*\n` +
          `Coût : ${cost} cr. | Solde après : ${credits - cost} cr.\n\n` +
          `Patientez...`,
        { parse_mode: 'Markdown' }
      );

      // Déduire les crédits
      deductCredits(userId, cost);

      // Télécharger la photo
      const fileLink = await ctx.telegram.getFileLink(largestPhoto.file_id);
      const response = await fetch(fileLink.href);
      const buffer = Buffer.from(await response.arrayBuffer());
      const imageDataUrl = await uploadImageToFal(buffer, 'image/jpeg');

      if (isImageRequest) {
        // IMAGE-TO-IMAGE
        const { imageUrl } = await generateImageFromPhoto(parsed, imageDataUrl);

        try {
          await ctx.replyWithPhoto(
            { url: imageUrl },
            {
              caption: `Image pour "${parsed.name}" !\nCr. restants : ${getCredits(userId)}`,
            }
          );
        } catch {
          await ctx.reply(`Image prête :\n${imageUrl}\nCr. restants : ${getCredits(userId)}`);
        }
      } else {
        // VIDEO
        const { videoUrl } = await generateProductVideo(parsed, imageDataUrl);

        try {
          await ctx.replyWithVideo(
            { url: videoUrl },
            {
              caption: `Vidéo pour "${parsed.name}" !\nCr. restants : ${getCredits(userId)}`,
            }
          );
        } catch {
          await ctx.reply(`Vidéo prête :\n${videoUrl}\nCr. restants : ${getCredits(userId)}`);
        }
      }
    } catch (error: any) {
      // Rembourser en cas d'erreur
      const userId = ctx.from?.id?.toString();
      const caption = ctx.message?.caption || '';
      const isImageRequest = caption.toLowerCase().startsWith('/image');
      const cost = isImageRequest ? COSTS.image : COSTS.video;

      if (userId) {
        addCredits(userId, cost);
      }

      console.error('[Bot] Error:', error);
      await ctx.reply(
        `Erreur lors de la génération. Vos ${cost} crédits ont été remboursés.\n${error.message || ''}`
      );
    }
  });
}

function setupTextHandler(b: Telegraf): void {
  b.on(message('text'), (ctx) => {
    if (ctx.message.text.startsWith('/')) return;

    ctx.reply(
      `Envoyez une *photo de produit* avec une légende :\n\n` +
        `*Vidéo :* \`NomProduit | Message\`\n` +
        `*Image :* \`/image NomProduit | Message\`\n\n` +
        `Tapez /help pour plus d'infos.`,
      { parse_mode: 'Markdown' }
    );
  });
}

export function startBot(): void {
  if (!config.telegramBotToken) {
    console.warn('[Bot] TELEGRAM_BOT_TOKEN non défini, bot désactivé.');
    return;
  }

  bot = new Telegraf(config.telegramBotToken);

  setupCommands(bot);
  setupPhotoHandler(bot);
  setupTextHandler(bot);

  bot.catch((err: any, ctx) => {
    console.error(`[Bot] Error for ${ctx?.updateType}:`, err);
  });

  bot.launch().then(() => {
    console.log('[Bot] Telegram bot started.');
  }).catch((err) => {
    console.error('[Bot] Failed to start:', err);
  });

  process.once('SIGINT', () => bot?.stop('SIGINT'));
  process.once('SIGTERM', () => bot?.stop('SIGTERM'));
}

export default bot;
