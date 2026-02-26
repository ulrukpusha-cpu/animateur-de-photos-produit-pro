# Animateur de Photos Produit Pro

Transformez vos photos de produits en videos publicitaires cinematiques grace a l'IA.

**Stack :** React 19 + TypeScript + Vite | Express + Telegraf | Fal.ai (Kling V3, FLUX, TTS)

## Architecture

```
frontend/   -> React webapp          -> Vercel
backend/    -> Express API + Bot TG  -> Railway
```

## Prerequis

- Node.js 18+
- Cle API Fal.ai (https://fal.ai/dashboard/keys)
- Token Bot Telegram (via @BotFather)

---

## Lancer en local

### 1. Backend

```bash
cd backend
cp .env.example .env
# Editer .env avec vos cles
npm install
npm run dev
```

Le serveur demarre sur `http://localhost:4000`

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

L'app est accessible sur `http://localhost:3000`

---

## Deploiement

### Vercel (Frontend)

1. Importer le repo dans Vercel
2. **Root Directory** : `frontend`
3. **Variables d'environnement** :
   - `VITE_API_URL` = URL de votre backend Railway (ex: `https://votre-app.up.railway.app`)

### Railway (Backend)

1. Creer un nouveau projet depuis le repo
2. **Root Directory** : `backend`
3. **Variables d'environnement** :
   - `FAL_KEY` = votre cle API Fal.ai
   - `TELEGRAM_BOT_TOKEN` = token de votre bot Telegram
   - `FRONTEND_URL` = URL de votre frontend Vercel (pour CORS)
   - `PORT` = 4000

### Post-deploiement

Mettre a jour `FRONTEND_URL` dans Railway avec l'URL Vercel exacte.

---

## Bot Telegram

Envoyez une photo avec legende au bot :

```
NomProduit | Message publicitaire
```

Options avancees :

```
NomProduit | Message | style=rotation-360 | ambiance=luxury | duree=8
```

**Styles :** rotation-360, action, unboxing, before-after
**Ambiances :** corporate, energetic, luxury, none
**Durees :** 5, 8, 15 secondes

---

## API Endpoints

| Methode | Route | Description |
|---------|-------|-------------|
| POST | /api/preview | Apercu image statique |
| POST | /api/generate | Lance generation video |
| GET | /api/status/:id | Statut de la generation |
| GET | /api/health | Health check |

---

## Git - Ajouter le remote et push

```bash
git remote add origin https://github.com/VOTRE_USER/VOTRE_REPO.git
git branch -M main
git push -u origin main
```
