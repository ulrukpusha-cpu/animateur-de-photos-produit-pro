import React, { useState, useRef, useCallback, useEffect } from 'react';
import { ProductFormData, GenerationStatus, VideoType, AmbianceType, DurationType } from './types';
import { generateVideo, generateImage, getCredits, buyCredits, verifyPayment } from './services/apiService';

type Tab = 'video' | 'image';

interface CreditPack {
  id: string;
  name: string;
  credits: number;
  price: number;
  currency: string;
}

const App: React.FC = () => {
  const [formData, setFormData] = useState<ProductFormData>({
    name: '', message: '', videoType: 'rotation-360',
    ambiance: 'corporate', duration: '5', image: null,
  });

  const [activeTab, setActiveTab] = useState<Tab>('video');
  const [status, setStatus] = useState<GenerationStatus>({ step: 'idle', message: '' });
  const [result, setResult] = useState<{ videoUrl?: string; imageUrl?: string; audioUrl?: string | null } | null>(null);
  const [credits, setCredits] = useState<number | null>(null);
  const [packs, setPacks] = useState<CreditPack[]>([]);
  const [showShop, setShowShop] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  // Charger les credits au demarrage
  useEffect(() => {
    getCredits().then(data => {
      setCredits(data.credits);
      setPacks(data.packs);
    }).catch(() => {});

    // Verifier paiement Wave au retour
    const params = new URLSearchParams(window.location.search);
    const payment = params.get('payment');
    const sessionId = params.get('session_id');
    if (payment === 'success' && sessionId) {
      verifyPayment(sessionId).then(data => {
        if (data.success && data.credits !== undefined) {
          setCredits(data.credits);
          alert(data.message || 'Paiement réussi !');
        }
      }).catch(() => {});
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  const refreshCredits = async () => {
    try {
      const data = await getCredits();
      setCredits(data.credits);
    } catch {}
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setFormData(prev => ({ ...prev, image: reader.result as string }));
        setResult(null);
      };
      reader.readAsDataURL(file);
    }
  };

  // ===== GENERATE VIDEO =====
  const handleGenerateVideo = async () => {
    if (!formData.image) { alert("Uploadez d'abord une photo."); return; }

    setResult(null);
    setStatus({ step: 'generating-video', message: "L'IA Kling V3 génère votre vidéo... Cela peut prendre 1 à 3 minutes." });

    try {
      const res = await generateVideo(formData);
      setResult({ videoUrl: res.videoUrl, audioUrl: res.audioUrl });
      if (res.credits !== undefined) setCredits(res.credits);
      setStatus({ step: 'completed', message: 'Vidéo générée avec succès !' });
    } catch (error: any) {
      setStatus({ step: 'error', message: error.message });
      if (error.message.includes('insuffisants')) setShowShop(true);
    }
  };

  // ===== GENERATE IMAGE =====
  const handleGenerateImage = async () => {
    if (!formData.name) { alert("Entrez un nom de produit."); return; }

    setResult(null);
    setStatus({ step: 'generating-preview', message: "L'IA FLUX génère votre image publicitaire..." });

    try {
      const res = await generateImage(formData);
      setResult({ imageUrl: res.imageUrl });
      if (res.credits !== undefined) setCredits(res.credits);
      setStatus({ step: 'completed', message: 'Image générée avec succès !' });
    } catch (error: any) {
      setStatus({ step: 'error', message: error.message });
      if (error.message.includes('insuffisants')) setShowShop(true);
    }
  };

  // ===== BUY CREDITS =====
  const handleBuyCredits = async (packId: string) => {
    try {
      const { checkoutUrl } = await buyCredits(packId);
      window.location.href = checkoutUrl;
    } catch (error: any) {
      alert(error.message || 'Erreur lors du paiement.');
    }
  };

  const playResult = useCallback(() => {
    if (!result) return;
    if (videoRef.current) { videoRef.current.currentTime = 0; videoRef.current.play(); }
    if (result.audioUrl) { new Audio(result.audioUrl).play().catch(() => {}); }
  }, [result]);

  const isBusy = !['idle', 'completed', 'error'].includes(status.step);

  return (
    <div className="min-h-screen p-4 md:p-8 flex flex-col items-center">
      {/* HEADER + CREDITS */}
      <header className="max-w-4xl w-full text-center mb-8">
        <h1 className="text-4xl md:text-5xl font-bold mb-3 gradient-text">Animateur de Photos Produit</h1>
        <p className="text-slate-400 text-lg mb-4">Transformez vos visuels statiques en publicités cinématiques en un clic.</p>

        {/* Credits Bar */}
        <div className="flex items-center justify-center gap-4">
          <div className="glass-panel px-4 py-2 rounded-full flex items-center gap-2">
            <i className="fa-solid fa-coins text-yellow-400"></i>
            <span className="text-white font-bold">{credits ?? '...'}</span>
            <span className="text-slate-400 text-sm">crédits</span>
          </div>
          <button
            onClick={() => setShowShop(!showShop)}
            className="bg-gradient-to-r from-yellow-500 to-orange-500 text-white px-4 py-2 rounded-full font-bold text-sm hover:from-yellow-400 hover:to-orange-400 transition-all active:scale-95"
          >
            <i className="fa-solid fa-cart-shopping mr-1"></i> ACHETER
          </button>
        </div>
      </header>

      {/* SHOP MODAL */}
      {showShop && (
        <div className="max-w-3xl w-full mb-8 glass-panel p-6 rounded-3xl">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-xl font-bold text-white">
              <i className="fa-solid fa-store mr-2 text-yellow-400"></i>Acheter des crédits
            </h2>
            <button onClick={() => setShowShop(false)} className="text-slate-400 hover:text-white">
              <i className="fa-solid fa-xmark text-xl"></i>
            </button>
          </div>
          <p className="text-slate-400 text-sm mb-4">
            Vidéo = 3 crédits | Image = 1 crédit | Paiement via Wave Mobile Money
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {packs.map(pack => (
              <button
                key={pack.id}
                onClick={() => handleBuyCredits(pack.id)}
                className="glass-panel p-4 rounded-2xl border border-indigo-500/30 hover:border-indigo-400 transition-all hover:bg-indigo-500/10 text-left"
              >
                <p className="text-lg font-bold text-white">{pack.name}</p>
                <p className="text-2xl font-bold text-yellow-400 my-2">{pack.credits} <span className="text-sm text-slate-400">crédits</span></p>
                <p className="text-indigo-300 font-bold">{pack.price.toLocaleString()} {pack.currency}</p>
              </button>
            ))}
          </div>
        </div>
      )}

      <main className="max-w-6xl w-full grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* LEFT: Form */}
        <div className="glass-panel p-6 rounded-3xl shadow-2xl flex flex-col space-y-6">
          {/* Upload */}
          <section>
            <label className="block text-sm font-semibold mb-2 text-indigo-300">PHOTO DU PRODUIT</label>
            <div
              onClick={() => !isBusy && fileInputRef.current?.click()}
              className={`relative h-56 border-2 border-dashed rounded-2xl cursor-pointer transition-all flex flex-col items-center justify-center overflow-hidden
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
                  <p className="text-slate-300 font-medium">Cliquez pour uploader</p>
                  <p className="text-slate-500 text-xs mt-1">PNG, JPG jusqu'à 10MB</p>
                </div>
              )}
            </div>
            <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={handleImageUpload} />
          </section>

          {/* Name + Message */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <section>
              <label className="block text-sm font-semibold mb-2 text-indigo-300 uppercase tracking-wider">Nom du produit</label>
              <input type="text" placeholder="Ex: Sneakers Air Max" value={formData.name}
                onChange={e => setFormData(prev => ({ ...prev, name: e.target.value }))}
                className="w-full bg-slate-800/50 border border-slate-700 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all" />
            </section>
            <section>
              <label className="block text-sm font-semibold mb-2 text-indigo-300 uppercase tracking-wider">Message publicitaire</label>
              <input type="text" placeholder="Ex: -30% cette semaine" value={formData.message}
                onChange={e => setFormData(prev => ({ ...prev, message: e.target.value }))}
                className="w-full bg-slate-800/50 border border-slate-700 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all" />
            </section>
          </div>

          {/* Options */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <section>
              <label className="block text-sm font-semibold mb-2 text-indigo-300 uppercase tracking-wider">Style</label>
              <select value={formData.videoType}
                onChange={e => setFormData(prev => ({ ...prev, videoType: e.target.value as VideoType }))}
                className="w-full bg-slate-800/50 border border-slate-700 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all">
                <option value="rotation-360">Rotation 360°</option>
                <option value="action">Produit en action</option>
                <option value="unboxing">Unboxing</option>
                <option value="before-after">Avant / Après</option>
              </select>
            </section>
            <section>
              <label className="block text-sm font-semibold mb-2 text-indigo-300 uppercase tracking-wider">Ambiance</label>
              <select value={formData.ambiance}
                onChange={e => setFormData(prev => ({ ...prev, ambiance: e.target.value as AmbianceType }))}
                className="w-full bg-slate-800/50 border border-slate-700 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all">
                <option value="corporate">Corporate pro</option>
                <option value="energetic">Énergique et fun</option>
                <option value="luxury">Luxe et élégant</option>
                <option value="none">Pas de son</option>
              </select>
            </section>
            <section>
              <label className="block text-sm font-semibold mb-2 text-indigo-300 uppercase tracking-wider">Durée</label>
              <select value={formData.duration}
                onChange={e => setFormData(prev => ({ ...prev, duration: e.target.value as DurationType }))}
                className="w-full bg-slate-800/50 border border-slate-700 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all">
                <option value="5">5 secondes</option>
                <option value="8">8 secondes</option>
                <option value="15">15 secondes</option>
              </select>
            </section>
          </div>

          {/* TAB SELECTOR */}
          <div className="flex gap-2 pt-2">
            <button onClick={() => setActiveTab('video')}
              className={`flex-1 py-2 rounded-xl font-bold text-sm transition-all ${activeTab === 'video' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-400 hover:bg-slate-700'}`}>
              <i className="fa-solid fa-film mr-1"></i> VIDÉO (3 cr.)
            </button>
            <button onClick={() => setActiveTab('image')}
              className={`flex-1 py-2 rounded-xl font-bold text-sm transition-all ${activeTab === 'image' ? 'bg-purple-600 text-white' : 'bg-slate-800 text-slate-400 hover:bg-slate-700'}`}>
              <i className="fa-solid fa-image mr-1"></i> IMAGE (1 cr.)
            </button>
          </div>

          {/* ACTION BUTTONS */}
          <div className="flex flex-col space-y-3">
            {activeTab === 'video' ? (
              <button onClick={handleGenerateVideo}
                disabled={isBusy || !formData.image}
                className={`w-full py-4 rounded-xl font-bold text-lg shadow-lg transition-all flex items-center justify-center space-x-2
                  ${isBusy || !formData.image ? 'bg-slate-700 cursor-not-allowed text-slate-400'
                    : 'bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 active:scale-95 shadow-indigo-500/20 shadow-xl'}`}>
                <i className={`fa-solid ${isBusy ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`}></i>
                <span>{isBusy ? 'CRÉATION EN COURS...' : 'ANIMER MON PRODUIT'}</span>
              </button>
            ) : (
              <button onClick={handleGenerateImage}
                disabled={isBusy || !formData.name}
                className={`w-full py-4 rounded-xl font-bold text-lg shadow-lg transition-all flex items-center justify-center space-x-2
                  ${isBusy || !formData.name ? 'bg-slate-700 cursor-not-allowed text-slate-400'
                    : 'bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 active:scale-95 shadow-purple-500/20 shadow-xl'}`}>
                <i className={`fa-solid ${isBusy ? 'fa-spinner fa-spin' : 'fa-image'}`}></i>
                <span>{isBusy ? 'CRÉATION EN COURS...' : 'GÉNÉRER UNE IMAGE PUB'}</span>
              </button>
            )}
          </div>
        </div>

        {/* RIGHT: Preview / Result */}
        <div className="glass-panel p-6 rounded-3xl shadow-2xl flex flex-col justify-center items-center min-h-[500px]">
          {/* Idle */}
          {status.step === 'idle' && !result && (
            <div className="text-center text-slate-500 space-y-4">
              <div className="w-20 h-20 bg-slate-800 rounded-full flex items-center justify-center mx-auto border border-slate-700">
                <i className="fa-solid fa-play text-2xl"></i>
              </div>
              <p className="max-w-xs mx-auto">Configurez votre produit et cliquez sur générer.</p>
            </div>
          )}

          {/* Loading */}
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
                  <div className="w-1.5 h-1.5 bg-indigo-500 rounded-full animate-bounce" style={{ animationDelay: '75ms' }}></div>
                  <div className="w-1.5 h-1.5 bg-indigo-500 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></div>
                  <div className="w-1.5 h-1.5 bg-indigo-500 rounded-full animate-bounce" style={{ animationDelay: '225ms' }}></div>
                </div>
                <p className="text-slate-500 text-sm italic">Le rendu IA haute fidélité prend un peu de temps...</p>
              </div>
            </div>
          )}

          {/* Error */}
          {status.step === 'error' && (
            <div className="text-center text-red-400 p-8">
              <i className="fa-solid fa-triangle-exclamation text-5xl mb-4"></i>
              <p className="text-lg font-semibold mb-4">{status.message}</p>
              <button onClick={() => { setStatus({ step: 'idle', message: '' }); refreshCredits(); }}
                className="bg-slate-800 hover:bg-slate-700 text-white px-6 py-2 rounded-full border border-slate-700 transition-colors">
                Réessayer
              </button>
            </div>
          )}

          {/* Video Result */}
          {result?.videoUrl && (
            <div className="w-full flex flex-col space-y-6">
              <div className="text-center mb-2">
                <span className="bg-green-500/20 text-green-300 text-xs font-bold px-3 py-1 rounded-full border border-green-500/30 uppercase tracking-widest">
                  Publicité Vidéo Générée
                </span>
              </div>
              <div className="rounded-2xl overflow-hidden shadow-2xl bg-black aspect-video border border-indigo-500/30">
                <video ref={videoRef} src={result.videoUrl} className="w-full h-full object-contain" controls loop />
              </div>
              <div className="flex flex-wrap gap-4 justify-center">
                <button onClick={playResult}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white px-8 py-3 rounded-xl font-bold flex items-center space-x-2 shadow-lg transition-all active:scale-95">
                  <i className="fa-solid fa-play"></i><span>JOUER</span>
                </button>
                <a href={result.videoUrl} download={`${formData.name.replace(/\s+/g, '_')}_ad.mp4`}
                  className="bg-slate-800 hover:bg-slate-700 text-white px-8 py-3 rounded-xl font-bold flex items-center space-x-2 border border-slate-700 transition-all active:scale-95">
                  <i className="fa-solid fa-download"></i><span>TÉLÉCHARGER</span>
                </a>
              </div>
            </div>
          )}

          {/* Image Result */}
          {result?.imageUrl && !result?.videoUrl && (
            <div className="w-full flex flex-col space-y-6">
              <div className="text-center mb-2">
                <span className="bg-purple-500/20 text-purple-300 text-xs font-bold px-3 py-1 rounded-full border border-purple-500/30 uppercase tracking-widest">
                  Image Publicitaire Générée
                </span>
              </div>
              <div className="rounded-2xl overflow-hidden shadow-2xl bg-black aspect-video border border-purple-500/30">
                <img src={result.imageUrl} className="w-full h-full object-contain" alt="Publicité générée" />
              </div>
              <div className="flex flex-wrap gap-4 justify-center">
                <a href={result.imageUrl} download={`${formData.name.replace(/\s+/g, '_')}_ad.jpg`} target="_blank" rel="noreferrer"
                  className="bg-purple-600 hover:bg-purple-500 text-white px-8 py-3 rounded-xl font-bold flex items-center space-x-2 shadow-lg transition-all active:scale-95">
                  <i className="fa-solid fa-download"></i><span>TÉLÉCHARGER L'IMAGE</span>
                </a>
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
