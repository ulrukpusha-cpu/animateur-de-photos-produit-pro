
import React, { useState, useRef, useCallback } from 'react';
import { ProductFormData, GenerationStatus, VideoType, AmbianceType, DurationType } from './types';
import { generateStaticPreview, startVideoGeneration, checkGenerationStatus } from './services/apiService';

const App: React.FC = () => {
  const [formData, setFormData] = useState<ProductFormData>({
    name: '',
    message: '',
    videoType: 'rotation-360',
    ambiance: 'corporate',
    duration: '5',
    image: null,
  });

  const [status, setStatus] = useState<GenerationStatus>({ step: 'idle', message: '' });
  const [result, setResult] = useState<{ videoUrl: string, audioUrl: string | null } | null>(null);
  const [staticPreview, setStaticPreview] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setFormData(prev => ({ ...prev, image: reader.result as string }));
        setStaticPreview(null);
        setResult(null);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleQuickPreview = async () => {
    if (!formData.image) {
      alert("Veuillez d'abord télécharger une photo de produit.");
      return;
    }

    setStaticPreview(null);
    setResult(null);
    setStatus({ step: 'generating-preview', message: 'Génération de l\'aperçu visuel...' });

    try {
      const previewUrl = await generateStaticPreview(formData);
      setStaticPreview(previewUrl);
      setStatus({ step: 'idle', message: '' });
    } catch (error: any) {
      console.error(error);
      setStatus({ step: 'error', message: error.message || "Échec de l'aperçu rapide." });
    }
  };

  const handleAnimate = async () => {
    if (!formData.image) {
      alert("Veuillez d'abord télécharger une photo de produit.");
      return;
    }

    setResult(null);
    setStaticPreview(null);
    setStatus({ step: 'submitting', message: 'Envoi au serveur de génération...' });

    try {
      // 1. Soumettre la generation (retour immediat avec requestId)
      const { requestId, audioUrl } = await startVideoGeneration(formData);

      setStatus({
        step: 'polling',
        message: 'L\'IA Kling V3 prépare votre animation... Cela peut prendre 1 à 3 minutes.'
      });

      // 2. Polling du statut
      const videoUrl = await new Promise<string>((resolve, reject) => {
        let attempts = 0;
        const maxAttempts = 72; // 6 min max (72 * 5s)

        const interval = setInterval(async () => {
          attempts++;
          try {
            const statusResult = await checkGenerationStatus(requestId);

            if (statusResult.status === 'COMPLETED' && statusResult.videoUrl) {
              clearInterval(interval);
              resolve(statusResult.videoUrl);
            } else if (statusResult.status === 'FAILED') {
              clearInterval(interval);
              reject(new Error('La génération a échoué. Veuillez réessayer.'));
            } else if (attempts >= maxAttempts) {
              clearInterval(interval);
              reject(new Error('Délai dépassé. La génération prend trop de temps.'));
            }

            // Mise a jour du message de progression
            if (statusResult.status === 'IN_PROGRESS') {
              setStatus({
                step: 'generating-video',
                message: 'Rendu en cours... L\'IA compose votre vidéo publicitaire.'
              });
            }
          } catch (err) {
            // Ignorer les erreurs reseau ponctuelles pendant le polling
            console.warn('[Polling] Erreur temporaire:', err);
          }
        }, 5000);
      });

      setResult({ videoUrl, audioUrl });
      setStatus({ step: 'completed', message: 'Vidéo générée avec succès !' });
    } catch (error: any) {
      console.error(error);
      setStatus({
        step: 'error',
        message: error.message || "Une erreur est survenue lors de la génération."
      });
    }
  };

  const playResult = useCallback(async () => {
    if (!result) return;

    if (videoRef.current) {
      videoRef.current.currentTime = 0;
      videoRef.current.play();
    }

    // Audio : lecture simple via URL (plus besoin de decoder du PCM16)
    if (result.audioUrl) {
      const audio = new Audio(result.audioUrl);
      audio.play().catch(e => console.warn('Lecture audio bloquée:', e));
    }
  }, [result]);

  const isBusy = !['idle', 'completed', 'error'].includes(status.step);

  return (
    <div className="min-h-screen p-4 md:p-8 flex flex-col items-center">
      <header className="max-w-4xl w-full text-center mb-10">
        <h1 className="text-4xl md:text-5xl font-bold mb-3 gradient-text">Animateur de Photos Produit</h1>
        <p className="text-slate-400 text-lg">Transformez vos visuels statiques en publicités cinématiques en un clic.</p>
      </header>

      <main className="max-w-6xl w-full grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Left Column: Form */}
        <div className="glass-panel p-6 rounded-3xl shadow-2xl flex flex-col space-y-6">
          <section>
            <label className="block text-sm font-semibold mb-2 text-indigo-300">PHOTO DU PRODUIT</label>
            <div
              onClick={() => !isBusy && fileInputRef.current?.click()}
              className={`relative h-64 border-2 border-dashed rounded-2xl cursor-pointer transition-all flex flex-col items-center justify-center overflow-hidden
                ${formData.image ? 'border-indigo-500 bg-indigo-500/5' : 'border-slate-600 hover:border-indigo-400 hover:bg-slate-800'}`}
            >
              {formData.image ? (
                <>
                  <img src={formData.image} alt="Preview" className="w-full h-full object-contain" />
                  <div className="absolute inset-0 bg-black/40 opacity-0 hover:opacity-100 flex items-center justify-center transition-opacity">
                    <span className="text-white font-medium">Changer d'image</span>
                  </div>
                </>
              ) : (
                <div className="text-center p-4">
                  <i className="fa-solid fa-cloud-arrow-up text-4xl mb-3 text-indigo-400"></i>
                  <p className="text-slate-300 font-medium">Glissez ou cliquez pour uploader</p>
                  <p className="text-slate-500 text-xs mt-1">PNG, JPG jusqu'à 10MB</p>
                </div>
              )}
            </div>
            <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={handleImageUpload} />
          </section>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <section>
              <label className="block text-sm font-semibold mb-2 text-indigo-300 uppercase tracking-wider">Nom du produit</label>
              <input
                type="text"
                placeholder="Ex: Sneakers Air Max"
                value={formData.name}
                onChange={e => setFormData(prev => ({ ...prev, name: e.target.value }))}
                className="w-full bg-slate-800/50 border border-slate-700 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
              />
            </section>
            <section>
              <label className="block text-sm font-semibold mb-2 text-indigo-300 uppercase tracking-wider">Message publicitaire</label>
              <input
                type="text"
                placeholder="Ex: -30% cette semaine"
                value={formData.message}
                onChange={e => setFormData(prev => ({ ...prev, message: e.target.value }))}
                className="w-full bg-slate-800/50 border border-slate-700 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
              />
            </section>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <section>
              <label className="block text-sm font-semibold mb-2 text-indigo-300 uppercase tracking-wider">Type de vidéo</label>
              <select
                value={formData.videoType}
                onChange={e => setFormData(prev => ({ ...prev, videoType: e.target.value as VideoType }))}
                className="w-full bg-slate-800/50 border border-slate-700 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
              >
                <option value="rotation-360">Rotation 360° élégante</option>
                <option value="action">Produit en action</option>
                <option value="unboxing">Unboxing dramatique</option>
                <option value="before-after">Avant / Après</option>
              </select>
            </section>
            <section>
              <label className="block text-sm font-semibold mb-2 text-indigo-300 uppercase tracking-wider">Ambiance sonore</label>
              <select
                value={formData.ambiance}
                onChange={e => setFormData(prev => ({ ...prev, ambiance: e.target.value as AmbianceType }))}
                className="w-full bg-slate-800/50 border border-slate-700 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
              >
                <option value="corporate">Corporate pro</option>
                <option value="energetic">Énergique et fun</option>
                <option value="luxury">Luxe et élégant</option>
                <option value="none">Pas de son</option>
              </select>
            </section>
            <section>
              <label className="block text-sm font-semibold mb-2 text-indigo-300 uppercase tracking-wider">Durée</label>
              <select
                value={formData.duration}
                onChange={e => setFormData(prev => ({ ...prev, duration: e.target.value as DurationType }))}
                className="w-full bg-slate-800/50 border border-slate-700 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
              >
                <option value="5">5 secondes</option>
                <option value="8">8 secondes</option>
                <option value="15">15 secondes</option>
              </select>
            </section>
          </div>

          <div className="flex flex-col space-y-3 pt-4">
            <button
              onClick={handleQuickPreview}
              disabled={isBusy || !formData.image}
              className={`w-full py-3 rounded-xl font-semibold border-2 transition-all flex items-center justify-center space-x-2
                ${isBusy || !formData.image
                  ? 'border-slate-700 text-slate-600 cursor-not-allowed'
                  : 'border-indigo-500 text-indigo-400 hover:bg-indigo-500/10 active:scale-95'}`}
            >
              <i className="fa-solid fa-eye"></i>
              <span>APERÇU DE LA DISPOSITION (RAPIDE)</span>
            </button>

            <button
              onClick={handleAnimate}
              disabled={isBusy || !formData.image}
              className={`w-full py-4 rounded-xl font-bold text-lg shadow-lg transition-all flex items-center justify-center space-x-2
                ${isBusy || !formData.image
                  ? 'bg-slate-700 cursor-not-allowed text-slate-400'
                  : 'bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 active:scale-95 shadow-indigo-500/20 shadow-xl'}`}
            >
              <i className={`fa-solid ${isBusy ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`}></i>
              <span>{isBusy ? 'CRÉATION EN COURS...' : 'ANIMER MON PRODUIT'}</span>
            </button>
          </div>
        </div>

        {/* Right Column: Preview / Result */}
        <div className="glass-panel p-6 rounded-3xl shadow-2xl flex flex-col justify-center items-center min-h-[500px]">
          {status.step === 'idle' && !result && !staticPreview && (
            <div className="text-center text-slate-500 space-y-4">
              <div className="w-20 h-20 bg-slate-800 rounded-full flex items-center justify-center mx-auto border border-slate-700">
                <i className="fa-solid fa-play text-2xl"></i>
              </div>
              <p className="max-w-xs mx-auto">Configurez votre produit à gauche pour voir la prévisualisation magique ici.</p>
            </div>
          )}

          {isBusy && (
            <div className="flex flex-col items-center space-y-6 w-full max-w-sm">
              <div className="relative w-32 h-32">
                <div className="absolute inset-0 border-4 border-indigo-500/20 rounded-full"></div>
                <div className="absolute inset-0 border-4 border-t-indigo-500 rounded-full animate-spin"></div>
                <div className="absolute inset-0 flex items-center justify-center">
                   <i className={`fa-solid ${status.step === 'generating-preview' ? 'fa-image' : 'fa-film'} text-3xl text-indigo-400 animate-pulse`}></i>
                </div>
              </div>
              <div className="text-center space-y-2">
                <p className="text-xl font-semibold text-white">{status.message}</p>
                <div className="flex justify-center space-x-1">
                   <div className="w-1.5 h-1.5 bg-indigo-500 rounded-full animate-bounce delay-75"></div>
                   <div className="w-1.5 h-1.5 bg-indigo-500 rounded-full animate-bounce delay-150"></div>
                   <div className="w-1.5 h-1.5 bg-indigo-500 rounded-full animate-bounce delay-225"></div>
                </div>
                {(status.step === 'generating-video' || status.step === 'polling') && (
                  <p className="text-slate-500 text-sm italic">Le rendu IA haute fidélité prend un peu de temps...</p>
                )}
              </div>
            </div>
          )}

          {status.step === 'error' && (
            <div className="text-center text-red-400 p-8">
              <i className="fa-solid fa-triangle-exclamation text-5xl mb-4"></i>
              <p className="text-lg font-semibold mb-4">{status.message}</p>
              <button
                onClick={() => setStatus({ step: 'idle', message: '' })}
                className="bg-slate-800 hover:bg-slate-700 text-white px-6 py-2 rounded-full border border-slate-700 transition-colors"
              >
                Réessayer
              </button>
            </div>
          )}

          {staticPreview && !result && status.step === 'idle' && (
            <div className="w-full flex flex-col space-y-6 animate-in fade-in zoom-in duration-300">
              <div className="text-center mb-2">
                <span className="bg-indigo-500/20 text-indigo-300 text-xs font-bold px-3 py-1 rounded-full border border-indigo-500/30 uppercase tracking-widest">
                  Aperçu de la disposition (Statique)
                </span>
              </div>
              <div className="relative group rounded-2xl overflow-hidden shadow-2xl bg-black aspect-video flex items-center justify-center border border-indigo-500/30">
                <img src={staticPreview} className="w-full h-full object-contain" alt="Aperçu rapide" />
              </div>
              <p className="text-slate-400 text-sm text-center">
                Ceci est une estimation rapide de la disposition visuelle. <br/>
                La vidéo finale utilisera Kling V3 pour une animation complète.
              </p>
              <button
                onClick={handleAnimate}
                className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-bold transition-all active:scale-95"
              >
                TOUT SEMBLE BON, ANIMER MAINTENANT
              </button>
            </div>
          )}

          {result && (
            <div className="w-full flex flex-col space-y-6 animate-in fade-in zoom-in duration-300">
              <div className="text-center mb-2">
                <span className="bg-green-500/20 text-green-300 text-xs font-bold px-3 py-1 rounded-full border border-green-500/30 uppercase tracking-widest">
                  Publicité Vidéo Générée
                </span>
              </div>
              <div className="relative group rounded-2xl overflow-hidden shadow-2xl bg-black aspect-video flex items-center justify-center border border-indigo-500/30">
                <video
                  ref={videoRef}
                  src={result.videoUrl}
                  className="w-full h-full object-contain"
                  controls
                  loop
                />
              </div>

              <div className="flex flex-wrap gap-4 justify-center">
                <button
                  onClick={playResult}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white px-8 py-3 rounded-xl font-bold flex items-center space-x-2 shadow-lg transition-all active:scale-95"
                >
                  <i className="fa-solid fa-play"></i>
                  <span>JOUER LA PUB</span>
                </button>
                <a
                  href={result.videoUrl}
                  download={`${formData.name.replace(/\s+/g, '_')}_ad.mp4`}
                  className="bg-slate-800 hover:bg-slate-700 text-white px-8 py-3 rounded-xl font-bold flex items-center space-x-2 border border-slate-700 transition-all active:scale-95"
                >
                  <i className="fa-solid fa-download"></i>
                  <span>TÉLÉCHARGER</span>
                </a>
              </div>

              <div className="bg-indigo-500/10 border border-indigo-500/20 p-4 rounded-xl flex items-start space-x-3">
                <i className="fa-solid fa-circle-info text-indigo-400 mt-1"></i>
                <p className="text-sm text-slate-300">
                  <span className="font-bold text-indigo-300">Astuce :</span> La musique et la voix-off sont calées sur l'ambiance <span className="capitalize">{formData.ambiance}</span>.
                </p>
              </div>
            </div>
          )}
        </div>
      </main>

      <footer className="mt-20 py-8 border-t border-slate-800 w-full max-w-6xl text-center text-slate-500 text-sm">
        <p>© 2025 Product Animator Pro - Propulsé par Fal.ai Kling V3 & FLUX</p>
      </footer>
    </div>
  );
};

export default App;
