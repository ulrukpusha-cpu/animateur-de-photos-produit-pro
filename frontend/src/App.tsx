import React, { useState, useRef, useEffect } from 'react';
import { ProductFormData, VideoType, AmbianceType, DurationType } from './types';
import { generateVideo, generateImage, getCredits, buyCredits, verifyPayment, getDjamoInfo, confirmDjamo } from './services/apiService';

type Tab = 'video' | 'image';
type AppStep = 'idle' | 'loading' | 'done' | 'error';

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
  const [step, setStep] = useState<AppStep>('idle');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [wasRefunded, setWasRefunded] = useState(false);

  const [resultVideoUrl, setResultVideoUrl] = useState<string | null>(null);
  const [resultImageUrl, setResultImageUrl] = useState<string | null>(null);

  const [credits, setCredits] = useState<number | null>(null);
  const [packs, setPacks] = useState<CreditPack[]>([]);
  const [showShop, setShowShop] = useState(false);
  const [djamoUrl, setDjamoUrl] = useState<string>('https://pay.djamo.com/pkbyg');
  const [djamoSelectedPack, setDjamoSelectedPack] = useState<string | null>(null);
  const [djamoConfirming, setDjamoConfirming] = useState(false);
  type PayMethod = 'djamo' | 'wave';
  const [payMethod, setPayMethod] = useState<PayMethod>('djamo');

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Charger crédits + vérifier paiement Wave au retour
  useEffect(() => {
    getCredits().then(data => {
      setCredits(data.credits);
      setPacks(data.packs);
    }).catch(() => {});

    getDjamoInfo().then(data => {
      setDjamoUrl(data.payUrl);
    }).catch(() => {});

    const params = new URLSearchParams(window.location.search);
    if (params.get('payment') === 'success' && params.get('session_id')) {
      verifyPayment(params.get('session_id')!).then(data => {
        if (data.success && data.credits !== undefined) {
          setCredits(data.credits);
          setStatusMsg(data.message || 'Paiement réussi ! Crédits ajoutés.');
          setStep('done');
        }
      }).catch(() => {});
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      setFormData(prev => ({ ...prev, image: reader.result as string }));
      clearResults();
    };
    reader.readAsDataURL(file);
  };

  const clearResults = () => {
    setResultVideoUrl(null);
    setResultImageUrl(null);
    setStep('idle');
    setErrorMsg('');
    setWasRefunded(false);
  };

  // ===== GENERATE VIDEO =====
  const handleGenerateVideo = async () => {
    if (!formData.image) return;
    if (!formData.name.trim()) { setErrorMsg('Entrez un nom de produit.'); setStep('error'); return; }

    clearResults();
    setStep('loading');
    setStatusMsg('Génération vidéo en cours... Kling V3 travaille (1-3 min)');

    try {
      const res = await generateVideo(formData);
      setResultVideoUrl(res.videoUrl);
      if (res.credits !== undefined) setCredits(res.credits);
      setStep('done');
      setStatusMsg('Vidéo générée !');
    } catch (error: any) {
      setErrorMsg(error.message);
      setStep('error');
      setWasRefunded(error.message?.includes('remboursé') || false);
      // Refresh credits — le backend a peut-être remboursé
      getCredits().then(d => setCredits(d.credits)).catch(() => {});
      if (error.message?.includes('insuffisants')) setShowShop(true);
    }
  };

  // ===== GENERATE IMAGE =====
  const handleGenerateImage = async () => {
    if (!formData.name.trim()) { setErrorMsg('Entrez un nom de produit.'); setStep('error'); return; }

    clearResults();
    setStep('loading');
    setStatusMsg(
      formData.image
        ? 'Amélioration de votre photo par l\'IA FLUX... (30s-1min)'
        : 'Génération d\'image par l\'IA FLUX... (30s-1min)'
    );

    try {
      const res = await generateImage(formData);
      setResultImageUrl(res.imageUrl);
      if (res.credits !== undefined) setCredits(res.credits);
      setStep('done');
      setStatusMsg('Image générée !');
    } catch (error: any) {
      setErrorMsg(error.message);
      setStep('error');
      setWasRefunded(error.message?.includes('remboursé') || false);
      getCredits().then(d => setCredits(d.credits)).catch(() => {});
      if (error.message?.includes('insuffisants')) setShowShop(true);
    }
  };

  // ===== BUY CREDITS (WAVE) =====
  const handleBuyWave = async (packId: string) => {
    try {
      const { checkoutUrl } = await buyCredits(packId);
      window.location.href = checkoutUrl;
    } catch (error: any) {
      setErrorMsg(error.message || 'Erreur lors du paiement.');
      setStep('error');
    }
  };

  // ===== BUY CREDITS (DJAMO) =====
  const handleDjamoStep1 = (packId: string) => {
    setDjamoSelectedPack(packId);
    // Ouvrir le lien Djamo dans un nouvel onglet
    window.open(djamoUrl, '_blank');
  };

  const handleDjamoConfirm = async () => {
    if (!djamoSelectedPack) return;
    setDjamoConfirming(true);
    try {
      const data = await confirmDjamo(djamoSelectedPack);
      if (data.success) {
        setCredits(data.credits);
        setDjamoSelectedPack(null);
        setShowShop(false);
        setStatusMsg(data.message || 'Crédits ajoutés !');
        setStep('done');
      }
    } catch (error: any) {
      setErrorMsg(error.message || 'Erreur confirmation.');
      setStep('error');
    } finally {
      setDjamoConfirming(false);
    }
  };

  const isLoading = step === 'loading';

  return (
    <div className="min-h-screen p-4 md:p-8 flex flex-col items-center">
      {/* HEADER */}
      <header className="max-w-4xl w-full text-center mb-8">
        <h1 className="text-3xl md:text-5xl font-bold mb-3 gradient-text">Animateur de Photos Produit</h1>
        <p className="text-slate-400 text-lg mb-4">Transformez vos photos en publicités pro grâce à l'IA</p>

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

      {/* SHOP */}
      {showShop && (
        <div className="max-w-3xl w-full mb-8 glass-panel p-6 rounded-3xl">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-xl font-bold text-white">
              <i className="fa-solid fa-store mr-2 text-yellow-400"></i>Acheter des crédits
            </h2>
            <button onClick={() => { setShowShop(false); setDjamoSelectedPack(null); }} className="text-slate-400 hover:text-white">
              <i className="fa-solid fa-xmark text-xl"></i>
            </button>
          </div>
          <p className="text-slate-400 text-sm mb-4">
            Vidéo = 3 crédits | Image = 1 crédit
          </p>

          {/* Payment method selector */}
          <div className="flex gap-2 mb-5">
            <button onClick={() => { setPayMethod('djamo'); setDjamoSelectedPack(null); }}
              className={`flex-1 py-2.5 rounded-xl font-bold text-sm transition-all ${payMethod === 'djamo' ? 'bg-green-600 text-white shadow-lg' : 'bg-slate-800 text-slate-400 hover:bg-slate-700'}`}>
              <i className="fa-solid fa-credit-card mr-1"></i> Djamo
            </button>
            <button onClick={() => { setPayMethod('wave'); setDjamoSelectedPack(null); }}
              className={`flex-1 py-2.5 rounded-xl font-bold text-sm transition-all ${payMethod === 'wave' ? 'bg-blue-600 text-white shadow-lg' : 'bg-slate-800 text-slate-400 hover:bg-slate-700'}`}>
              <i className="fa-solid fa-mobile-screen mr-1"></i> Wave
            </button>
          </div>

          {/* Djamo flow */}
          {payMethod === 'djamo' && !djamoSelectedPack && (
            <div>
              <p className="text-green-400 text-xs mb-3">
                <i className="fa-solid fa-info-circle mr-1"></i>
                Choisissez un pack, payez via Djamo, puis confirmez.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {packs.map(pack => (
                  <button
                    key={pack.id}
                    onClick={() => handleDjamoStep1(pack.id)}
                    className="glass-panel p-4 rounded-2xl border border-green-500/30 hover:border-green-400 transition-all hover:bg-green-500/10 text-left"
                  >
                    <p className="text-lg font-bold text-white">{pack.name}</p>
                    <p className="text-2xl font-bold text-yellow-400 my-2">{pack.credits} <span className="text-sm text-slate-400">crédits</span></p>
                    <p className="text-green-300 font-bold">{pack.price.toLocaleString()} {pack.currency}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Djamo confirmation step */}
          {payMethod === 'djamo' && djamoSelectedPack && (
            <div className="text-center space-y-4">
              <div className="bg-green-500/10 border border-green-500/30 rounded-2xl p-5">
                <i className="fa-solid fa-arrow-up-right-from-square text-3xl text-green-400 mb-3"></i>
                <p className="text-white font-bold text-lg mb-1">
                  Payez {packs.find(p => p.id === djamoSelectedPack)?.price.toLocaleString()} XOF via Djamo
                </p>
                <p className="text-slate-400 text-sm mb-4">
                  La page Djamo s'est ouverte dans un nouvel onglet. Effectuez le paiement puis revenez ici.
                </p>
                <div className="flex gap-3 justify-center">
                  <button
                    onClick={handleDjamoConfirm}
                    disabled={djamoConfirming}
                    className="bg-green-600 hover:bg-green-500 text-white px-6 py-3 rounded-xl font-bold transition-all active:scale-95 disabled:opacity-50"
                  >
                    {djamoConfirming ? (
                      <><i className="fa-solid fa-spinner fa-spin mr-2"></i>Confirmation...</>
                    ) : (
                      <><i className="fa-solid fa-check mr-2"></i>J'ai payé</>
                    )}
                  </button>
                  <button
                    onClick={() => window.open(djamoUrl, '_blank')}
                    className="bg-slate-800 hover:bg-slate-700 text-white px-4 py-3 rounded-xl font-bold border border-slate-700 transition-all"
                  >
                    <i className="fa-solid fa-arrow-up-right-from-square mr-1"></i> Rouvrir Djamo
                  </button>
                </div>
              </div>
              <button onClick={() => setDjamoSelectedPack(null)} className="text-slate-500 text-sm hover:text-slate-300">
                <i className="fa-solid fa-arrow-left mr-1"></i> Choisir un autre pack
              </button>
            </div>
          )}

          {/* Wave flow */}
          {payMethod === 'wave' && (
            <div>
              <p className="text-blue-400 text-xs mb-3">
                <i className="fa-solid fa-info-circle mr-1"></i>
                Paiement automatique via Wave Mobile Money.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {packs.map(pack => (
                  <button
                    key={pack.id}
                    onClick={() => handleBuyWave(pack.id)}
                    className="glass-panel p-4 rounded-2xl border border-blue-500/30 hover:border-blue-400 transition-all hover:bg-blue-500/10 text-left"
                  >
                    <p className="text-lg font-bold text-white">{pack.name}</p>
                    <p className="text-2xl font-bold text-yellow-400 my-2">{pack.credits} <span className="text-sm text-slate-400">crédits</span></p>
                    <p className="text-blue-300 font-bold">{pack.price.toLocaleString()} {pack.currency}</p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <main className="max-w-6xl w-full grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* LEFT: Form */}
        <div className="glass-panel p-6 rounded-3xl shadow-2xl flex flex-col space-y-5">
          {/* Upload */}
          <section>
            <label className="block text-sm font-semibold mb-2 text-indigo-300 uppercase tracking-wider">Photo du produit</label>
            <div
              onClick={() => !isLoading && fileInputRef.current?.click()}
              className={`relative h-52 border-2 border-dashed rounded-2xl cursor-pointer transition-all flex flex-col items-center justify-center overflow-hidden
                ${formData.image ? 'border-indigo-500 bg-indigo-500/5' : 'border-slate-600 hover:border-indigo-400 hover:bg-slate-800'}`}
            >
              {formData.image ? (
                <>
                  <img src={formData.image} alt="Produit" className="w-full h-full object-contain" />
                  <div className="absolute inset-0 bg-black/40 opacity-0 hover:opacity-100 flex items-center justify-center transition-opacity">
                    <span className="text-white font-medium">Changer la photo</span>
                  </div>
                </>
              ) : (
                <div className="text-center p-4">
                  <i className="fa-solid fa-cloud-arrow-up text-4xl mb-3 text-indigo-400"></i>
                  <p className="text-slate-300 font-medium">Cliquez pour uploader votre photo produit</p>
                  <p className="text-slate-500 text-xs mt-1">PNG, JPG — requis pour vidéo, optionnel pour image</p>
                </div>
              )}
            </div>
            <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={handleImageUpload} />
          </section>

          {/* Name + Message */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <section>
              <label className="block text-sm font-semibold mb-2 text-indigo-300 uppercase tracking-wider">Nom du produit *</label>
              <input type="text" placeholder="Ex: Sneakers Air Max" value={formData.name}
                onChange={e => setFormData(prev => ({ ...prev, name: e.target.value }))}
                className="w-full bg-slate-800/50 border border-slate-700 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all" />
            </section>
            <section>
              <label className="block text-sm font-semibold mb-2 text-indigo-300 uppercase tracking-wider">Message pub</label>
              <input type="text" placeholder="Ex: -30% cette semaine" value={formData.message}
                onChange={e => setFormData(prev => ({ ...prev, message: e.target.value }))}
                className="w-full bg-slate-800/50 border border-slate-700 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all" />
            </section>
          </div>

          {/* Options */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <section>
              <label className="block text-sm font-semibold mb-2 text-indigo-300 uppercase tracking-wider">Style vidéo</label>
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
                <option value="energetic">Dynamique et fun</option>
                <option value="luxury">Luxe et élégant</option>
                <option value="none">Neutre</option>
              </select>
            </section>
            <section>
              <label className="block text-sm font-semibold mb-2 text-indigo-300 uppercase tracking-wider">Durée vidéo</label>
              <select value={formData.duration}
                onChange={e => setFormData(prev => ({ ...prev, duration: e.target.value as DurationType }))}
                className="w-full bg-slate-800/50 border border-slate-700 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all">
                <option value="5">5 secondes</option>
                <option value="10">10 secondes</option>
                <option value="15">15 secondes</option>
              </select>
            </section>
          </div>

          {/* TAB SELECTOR */}
          <div className="flex gap-2 pt-2">
            <button onClick={() => { setActiveTab('video'); clearResults(); }}
              className={`flex-1 py-2.5 rounded-xl font-bold text-sm transition-all ${activeTab === 'video' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-500/30' : 'bg-slate-800 text-slate-400 hover:bg-slate-700'}`}>
              <i className="fa-solid fa-film mr-1"></i> VIDEO (3 cr.)
            </button>
            <button onClick={() => { setActiveTab('image'); clearResults(); }}
              className={`flex-1 py-2.5 rounded-xl font-bold text-sm transition-all ${activeTab === 'image' ? 'bg-purple-600 text-white shadow-lg shadow-purple-500/30' : 'bg-slate-800 text-slate-400 hover:bg-slate-700'}`}>
              <i className="fa-solid fa-image mr-1"></i> IMAGE (1 cr.)
            </button>
          </div>

          {/* Hint */}
          {activeTab === 'image' && (
            <p className="text-slate-500 text-xs text-center -mt-2">
              {formData.image
                ? 'Votre photo sera améliorée par l\'IA (image-to-image)'
                : 'Sans photo, l\'IA créera une image de zéro (text-to-image)'}
            </p>
          )}

          {/* ACTION BUTTON */}
          {activeTab === 'video' ? (
            <button onClick={handleGenerateVideo}
              disabled={isLoading || !formData.image || !formData.name.trim()}
              className={`w-full py-4 rounded-xl font-bold text-lg shadow-lg transition-all flex items-center justify-center gap-2
                ${isLoading || !formData.image || !formData.name.trim()
                  ? 'bg-slate-700 cursor-not-allowed text-slate-500'
                  : 'bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 active:scale-[0.98] shadow-indigo-500/20 shadow-xl text-white'}`}>
              <i className={`fa-solid ${isLoading ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`}></i>
              {isLoading ? 'GENERATION EN COURS...' : 'ANIMER MON PRODUIT'}
            </button>
          ) : (
            <button onClick={handleGenerateImage}
              disabled={isLoading || !formData.name.trim()}
              className={`w-full py-4 rounded-xl font-bold text-lg shadow-lg transition-all flex items-center justify-center gap-2
                ${isLoading || !formData.name.trim()
                  ? 'bg-slate-700 cursor-not-allowed text-slate-500'
                  : 'bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 active:scale-[0.98] shadow-purple-500/20 shadow-xl text-white'}`}>
              <i className={`fa-solid ${isLoading ? 'fa-spinner fa-spin' : 'fa-image'}`}></i>
              {isLoading ? 'GENERATION EN COURS...' : 'GENERER IMAGE PUB'}
            </button>
          )}
        </div>

        {/* RIGHT: Result Panel */}
        <div className="glass-panel p-6 rounded-3xl shadow-2xl flex flex-col justify-center items-center min-h-[500px]">
          {/* Idle */}
          {step === 'idle' && (
            <div className="text-center text-slate-500 space-y-4">
              <div className="w-20 h-20 bg-slate-800 rounded-full flex items-center justify-center mx-auto border border-slate-700">
                <i className="fa-solid fa-play text-2xl"></i>
              </div>
              <p className="max-w-xs mx-auto">Uploadez une photo, configurez et cliquez sur Générer.</p>
            </div>
          )}

          {/* Loading */}
          {step === 'loading' && (
            <div className="flex flex-col items-center space-y-6 w-full max-w-sm">
              <div className="relative w-28 h-28">
                <div className="absolute inset-0 border-4 border-indigo-500/20 rounded-full"></div>
                <div className="absolute inset-0 border-4 border-t-indigo-500 rounded-full animate-spin"></div>
                <div className="absolute inset-0 flex items-center justify-center">
                  <i className={`fa-solid ${activeTab === 'video' ? 'fa-film' : 'fa-image'} text-3xl text-indigo-400 animate-pulse`}></i>
                </div>
              </div>
              <div className="text-center space-y-2">
                <p className="text-lg font-semibold text-white">{statusMsg}</p>
                <div className="flex justify-center gap-1">
                  <div className="w-1.5 h-1.5 bg-indigo-500 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></div>
                  <div className="w-1.5 h-1.5 bg-indigo-500 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></div>
                  <div className="w-1.5 h-1.5 bg-indigo-500 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></div>
                </div>
                <p className="text-slate-500 text-sm italic">L'IA travaille, ne fermez pas la page...</p>
              </div>
            </div>
          )}

          {/* Error */}
          {step === 'error' && (
            <div className="text-center p-6 max-w-sm">
              <i className="fa-solid fa-triangle-exclamation text-4xl mb-4 text-red-400"></i>
              <p className="text-lg font-semibold text-red-300 mb-2">{errorMsg}</p>
              {wasRefunded && (
                <p className="text-green-400 text-sm mb-4">
                  <i className="fa-solid fa-rotate-left mr-1"></i> Vos crédits ont été remboursés automatiquement.
                </p>
              )}
              <button onClick={clearResults}
                className="bg-slate-800 hover:bg-slate-700 text-white px-6 py-2 rounded-full border border-slate-700 transition-colors">
                Réessayer
              </button>
            </div>
          )}

          {/* Video Result */}
          {step === 'done' && resultVideoUrl && (
            <div className="w-full flex flex-col space-y-5">
              <div className="text-center">
                <span className="bg-green-500/20 text-green-300 text-xs font-bold px-3 py-1 rounded-full border border-green-500/30 uppercase tracking-widest">
                  Video Generee
                </span>
              </div>
              <div className="rounded-2xl overflow-hidden shadow-2xl bg-black aspect-video border border-indigo-500/30">
                <video src={resultVideoUrl} className="w-full h-full object-contain" controls loop autoPlay muted />
              </div>
              <div className="flex flex-wrap gap-3 justify-center">
                <a href={resultVideoUrl} download={`${formData.name.replace(/\s+/g, '_')}_video.mp4`} target="_blank" rel="noreferrer"
                  className="bg-indigo-600 hover:bg-indigo-500 text-white px-6 py-3 rounded-xl font-bold flex items-center gap-2 shadow-lg transition-all active:scale-95">
                  <i className="fa-solid fa-download"></i> Telecharger
                </a>
                <button onClick={clearResults}
                  className="bg-slate-800 hover:bg-slate-700 text-white px-6 py-3 rounded-xl font-bold flex items-center gap-2 border border-slate-700 transition-all active:scale-95">
                  <i className="fa-solid fa-plus"></i> Nouveau
                </button>
              </div>
            </div>
          )}

          {/* Image Result */}
          {step === 'done' && resultImageUrl && !resultVideoUrl && (
            <div className="w-full flex flex-col space-y-5">
              <div className="text-center">
                <span className="bg-purple-500/20 text-purple-300 text-xs font-bold px-3 py-1 rounded-full border border-purple-500/30 uppercase tracking-widest">
                  Image Generee
                </span>
              </div>
              <div className="rounded-2xl overflow-hidden shadow-2xl bg-black aspect-video border border-purple-500/30">
                <img src={resultImageUrl} className="w-full h-full object-contain" alt="Image pub" />
              </div>
              <div className="flex flex-wrap gap-3 justify-center">
                <a href={resultImageUrl} download={`${formData.name.replace(/\s+/g, '_')}_image.jpg`} target="_blank" rel="noreferrer"
                  className="bg-purple-600 hover:bg-purple-500 text-white px-6 py-3 rounded-xl font-bold flex items-center gap-2 shadow-lg transition-all active:scale-95">
                  <i className="fa-solid fa-download"></i> Telecharger
                </a>
                <button onClick={clearResults}
                  className="bg-slate-800 hover:bg-slate-700 text-white px-6 py-3 rounded-xl font-bold flex items-center gap-2 border border-slate-700 transition-all active:scale-95">
                  <i className="fa-solid fa-plus"></i> Nouveau
                </button>
              </div>
            </div>
          )}

          {/* Payment success msg */}
          {step === 'done' && !resultVideoUrl && !resultImageUrl && statusMsg && (
            <div className="text-center p-6">
              <i className="fa-solid fa-check-circle text-4xl mb-4 text-green-400"></i>
              <p className="text-lg font-semibold text-green-300">{statusMsg}</p>
            </div>
          )}
        </div>
      </main>

      <footer className="mt-16 py-6 border-t border-slate-800 w-full max-w-6xl text-center text-slate-500 text-sm">
        <p>Product Animator Pro — Propulsé par Fal.ai Kling V3 & FLUX</p>
      </footer>
    </div>
  );
};

export default App;
