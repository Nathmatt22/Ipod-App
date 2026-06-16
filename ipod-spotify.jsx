import React, { useState, useRef, useEffect } from 'react';
import { Play, Pause, SkipBack, SkipForward, Music, LogOut } from 'lucide-react';

// Icône Spotify SVG
const SpotifyIcon = ({ className }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.315-.74.42-1.14.175-3.12-1.92-6.927-2.355-11.494-1.29-.42.12-.84-.12-.96-.51-.12-.42.12-.84.51-.96 5.037-1.2 9.123-.615 12.563 1.49.42.18.945-.135 1.141-.425.24-.315.12-.84-.188-1.02-.74-.465-1.8-.435-2.405.09.24-.2.42-.56.42-.935V6.07c0-.835-.67-1.5-1.5-1.5H5.5c-.825 0-1.5.675-1.5 1.5v12.37c0 .84.675 1.5 1.5 1.5h1.5c.825 0 1.5-.66 1.5-1.5V9.854c0-.12.066-.234.15-.3.285-.375.84-.375 1.125 0 .09.066.15.18.15.3v8.569c0 .84.675 1.5 1.5 1.5H10c.825 0 1.5-.66 1.5-1.5v-5.62c0-.75.6-1.359 1.35-1.359s1.35.609 1.35 1.36v5.619c0 .84.675 1.5 1.5 1.5h1.5c.825 0 1.5-.66 1.5-1.5V10.77c0-.36-.148-.72-.41-.972z"/>
  </svg>
);

// ⚠️ REMPLACE CES VALEURS PAR TON CLIENT ID ET REDIRECT URI
const SPOTIFY_CLIENT_ID = 'YOUR_CLIENT_ID_HERE';
const SPOTIFY_REDIRECT_URI = window.location.origin;

export default function iPodApp() {
  const [isConnected, setIsConnected] = useState(false);
  const [accessToken, setAccessToken] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTrack, setCurrentTrack] = useState({
    title: 'Aucune chanson',
    artist: 'Démarre une lecture',
    progress: 0,
    duration: 1,
    image: null
  });
  const [username, setUsername] = useState('');
  const wheelRef = useRef(null);
  const [lastAngle, setLastAngle] = useState(0);
  const pollingIntervalRef = useRef(null);

  // Vérifier le token à la décharge
  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.substring(1));
    const token = params.get('access_token');
    
    if (token) {
      setAccessToken(token);
      setIsConnected(true);
      getUserProfile(token);
      fetchCurrentTrack(token);
      
      // Polling toutes les 1 seconde pour mettre à jour
      const interval = setInterval(() => fetchCurrentTrack(token), 1000);
      pollingIntervalRef.current = interval;
      
      // Nettoyer l'URL
      window.history.replaceState({}, document.title, window.location.pathname);
    }

    return () => {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
      }
    };
  }, []);

  // Se déconnecter
  const handleLogout = () => {
    setIsConnected(false);
    setAccessToken(null);
    setUsername('');
    if (pollingIntervalRef.current) {
      clearInterval(pollingIntervalRef.current);
    }
  };

  // Connexion Spotify
  const handleSpotifyLogin = () => {
    const scopes = ['user-read-private', 'user-read-email', 'user-read-playback-state', 'user-modify-playback-state'];
    const authUrl = `https://accounts.spotify.com/authorize?client_id=${SPOTIFY_CLIENT_ID}&response_type=token&redirect_uri=${encodeURIComponent(SPOTIFY_REDIRECT_URI)}&scope=${encodeURIComponent(scopes.join(' '))}`;
    window.location.href = authUrl;
  };

  // Récupérer le profil utilisateur
  const getUserProfile = async (token) => {
    try {
      const response = await fetch('https://api.spotify.com/v1/me', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await response.json();
      setUsername(data.display_name || data.email || 'Utilisateur');
    } catch (error) {
      console.error('Error fetching profile:', error);
    }
  };

  // Récupérer la chanson en cours
  const fetchCurrentTrack = async (token) => {
    try {
      const response = await fetch('https://api.spotify.com/v1/me/player/currently-playing', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      
      if (response.status === 204 || !response.ok) return;
      
      const data = await response.json();
      if (data && data.item) {
        setCurrentTrack({
          title: data.item.name,
          artist: data.item.artists[0]?.name || 'Unknown',
          progress: data.progress_ms || 0,
          duration: data.item.duration_ms || 1,
          image: data.item.album?.images[0]?.url || null
        });
        setIsPlaying(data.is_playing);
      }
    } catch (error) {
      console.error('Error fetching current track:', error);
    }
  };

  // Play/Pause
  const handlePlayPause = async () => {
    if (!accessToken) return;
    try {
      const endpoint = isPlaying ? '/pause' : '/play';
      await fetch(`https://api.spotify.com/v1/me/player${endpoint}`, {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      setIsPlaying(!isPlaying);
      triggerHaptic('long');
      playSound(isPlaying ? 600 : 1000);
    } catch (error) {
      console.error('Error toggling playback:', error);
    }
  };

  // Skip suivant
  const handleNext = async () => {
    if (!accessToken) return;
    try {
      await fetch('https://api.spotify.com/v1/me/player/next', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      triggerHaptic('double');
      playSound(1200);
    } catch (error) {
      console.error('Error skipping:', error);
    }
  };

  // Contrôler la position de la chanson
  const seekTrack = async (positionMs) => {
    if (!accessToken) return;
    try {
      await fetch(`https://api.spotify.com/v1/me/player/seek?position_ms=${Math.round(positionMs)}`, {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
    } catch (error) {
      console.error('Error seeking:', error);
    }
  };

  // Fonction pour les vibrations haptiques
  const triggerHaptic = (pattern = 'click') => {
    if ('vibrate' in navigator) {
      if (pattern === 'click') navigator.vibrate(10);
      if (pattern === 'double') navigator.vibrate([10, 10, 10]);
      if (pattern === 'long') navigator.vibrate(50);
    }
  };

  // Fonction pour jouer un son
  const playSound = (frequency = 800) => {
    try {
      const audioContext = new (window.AudioContext || window.webkitAudioContext)();
      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();
      
      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);
      oscillator.frequency.value = frequency;
      gainNode.gain.setValueAtTime(0.1, audioContext.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.1);
      
      oscillator.start(audioContext.currentTime);
      oscillator.stop(audioContext.currentTime + 0.1);
    } catch (error) {
      console.error('Error playing sound:', error);
    }
  };

  // Gestion de la molette (souris)
  const handleWheelEvent = (e) => {
    if (!isConnected) return;
    e.preventDefault();
    triggerHaptic('click');
    playSound(800);

    const deltaY = e.deltaY > 0 ? 1000 : -1000; // 1 seconde par cran
    
    const newProgress = Math.max(0, Math.min(currentTrack.duration, currentTrack.progress + deltaY));
    setCurrentTrack(prev => ({
      ...prev,
      progress: newProgress
    }));
    
    seekTrack(newProgress);
  };

  // Gestion tactile circulaire
  const handleTouchWheel = (e) => {
    if (!isConnected || !wheelRef.current) return;
    
    const touch = e.touches[0];
    const rect = wheelRef.current.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    
    const angle = Math.atan2(touch.clientY - centerY, touch.clientX - centerX) * (180 / Math.PI);
    const diff = angle - lastAngle;
    
    if (Math.abs(diff) > 2) {
      triggerHaptic('click');
      playSound(diff > 0 ? 900 : 700);
      
      const newProgress = Math.max(0, Math.min(currentTrack.duration, currentTrack.progress + (diff > 0 ? 1000 : -1000)));
      setCurrentTrack(prev => ({
        ...prev,
        progress: newProgress
      }));
      
      seekTrack(newProgress);
    }
    
    setLastAngle(angle);
  };

  // Écran de connexion
  if (!isConnected) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-black flex items-center justify-center p-4 font-sans">
        <div className="w-full max-w-sm">
          <div className="bg-black rounded-3xl shadow-2xl overflow-hidden border-8 border-slate-700">
            {/* Top bezel */}
            <div className="h-16 bg-gradient-to-b from-slate-600 to-slate-800 border-b border-slate-900 flex items-center justify-center">
              <div className="text-white text-sm font-bold tracking-wider">iPod Touch</div>
            </div>

            {/* LCD Display */}
            <div className="bg-gradient-to-br from-amber-50 to-yellow-100 p-6 min-h-96 flex flex-col justify-center items-center gap-8 relative overflow-hidden">
              <div className="absolute inset-0 bg-gradient-to-b from-white/30 to-transparent pointer-events-none"></div>

              <div className="relative z-10 text-center space-y-6">
                <Music className="w-24 h-24 text-slate-400 mx-auto" />
                
                <div>
                  <h1 className="text-2xl font-bold text-slate-900 mb-2">Connexion</h1>
                  <p className="text-sm text-slate-600">Connecte-toi à Spotify pour écouter</p>
                </div>

                <button
                  onClick={handleSpotifyLogin}
                  className="bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700 text-white font-bold py-3 px-6 rounded-lg flex items-center gap-2 justify-center transition-all active:scale-95 w-full"
                >
                  <SpotifyIcon className="w-5 h-5" />
                  Se connecter à Spotify
                </button>

                <p className="text-xs text-slate-500 mt-4 px-4">
                  <strong>⚠️ IMPORTANT :</strong> Remplace <code className="bg-slate-700 px-1 text-slate-100">YOUR_CLIENT_ID_HERE</code> par ton Spotify Client ID dans le code source
                </p>
              </div>
            </div>

            {/* Bottom bezel */}
            <div className="h-8 bg-gradient-to-b from-slate-800 to-slate-700 border-t border-slate-600"></div>
          </div>

          <div className="mt-8 max-w-sm mx-auto text-center text-slate-400 text-xs space-y-2">
            <p><strong>Comment obtenir ton Client ID :</strong></p>
            <ol className="text-left space-y-1 bg-slate-800 p-3 rounded">
              <li>1. Va sur <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener noreferrer" className="text-green-400 hover:underline">developer.spotify.com</a></li>
              <li>2. Crée une app (gratuit)</li>
              <li>3. Copie ton Client ID</li>
              <li>4. Remplace la valeur dans le code</li>
            </ol>
          </div>
        </div>
      </div>
    );
  }

  // Écran principal
  const progressPercent = (currentTrack.progress / currentTrack.duration) * 100;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-black flex items-center justify-center p-4 font-sans">
      {/* iPod Classic Design */}
      <div className="w-full max-w-sm">
        {/* Screen */}
        <div className="bg-black rounded-3xl shadow-2xl overflow-hidden border-8 border-slate-700 relative">
          {/* Top bezel */}
          <div className="h-16 bg-gradient-to-b from-slate-600 to-slate-800 border-b border-slate-900 flex items-center justify-between px-4">
            <div className="text-white text-sm font-bold tracking-wider">♫ Spotify</div>
            <button
              onClick={handleLogout}
              className="p-1 hover:bg-slate-700 rounded transition-colors"
              title="Déconnexion"
            >
              <LogOut className="w-4 h-4 text-white" />
            </button>
          </div>

          {/* LCD Display */}
          <div className="bg-gradient-to-br from-amber-50 to-yellow-100 p-6 min-h-96 flex flex-col justify-between relative overflow-hidden">
            {/* Reflection effect */}
            <div className="absolute inset-0 bg-gradient-to-b from-white/30 to-transparent pointer-events-none"></div>

            <div className="relative z-10">
              {/* Album Art Area */}
              <div className="bg-gradient-to-br from-purple-400 to-pink-400 rounded-lg aspect-square mb-4 shadow-lg flex items-center justify-center overflow-hidden">
                {currentTrack.image ? (
                  <img src={currentTrack.image} alt="Album" className="w-full h-full object-cover" />
                ) : (
                  <Music className="w-16 h-16 text-white opacity-50" />
                )}
              </div>

              {/* Song Info */}
              <div className="space-y-2">
                <p className="font-bold text-slate-900 text-sm truncate">{currentTrack.title}</p>
                <p className="text-xs text-slate-700 truncate">{currentTrack.artist}</p>
                <p className="text-xs text-slate-600 mt-2">👤 {username}</p>
              </div>

              {/* Progress Bar */}
              <div className="mt-4 space-y-1">
                <div className="h-1 bg-slate-300 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-green-500 to-green-600 transition-all duration-100"
                    style={{ width: `${progressPercent}%` }}
                  ></div>
                </div>
                <div className="flex justify-between text-xs text-slate-600">
                  <span>{Math.floor(currentTrack.progress / 1000)}s</span>
                  <span>{Math.floor(currentTrack.duration / 1000 / 60)}m {Math.floor((currentTrack.duration / 1000) % 60)}s</span>
                </div>
              </div>

              {/* Playing indicator */}
              <div className="mt-4 text-center">
                <span className={`text-xs font-semibold ${isPlaying ? 'text-green-600 animate-pulse' : 'text-slate-500'}`}>
                  {isPlaying ? '▶ En cours...' : '⏸ En pause'}
                </span>
              </div>
            </div>
          </div>

          {/* Clickwheel */}
          <div className="bg-gradient-to-b from-slate-700 to-slate-900 p-8 flex justify-center">
            <div
              ref={wheelRef}
              onWheel={handleWheelEvent}
              onTouchMove={handleTouchWheel}
              className="w-48 h-48 rounded-full cursor-pointer select-none group relative"
              style={{
                background: 'radial-gradient(circle at 30% 30%, rgba(255,255,255,0.1), rgba(0,0,0,0.3))',
                boxShadow: `
                  inset 0 2px 5px rgba(0,0,0,0.5),
                  inset 0 -2px 5px rgba(255,255,255,0.1),
                  0 10px 30px rgba(0,0,0,0.7)
                `
              }}
            >
              {/* Wheel segments */}
              {[...Array(8)].map((_, i) => (
                <div
                  key={i}
                  className="absolute w-full h-full"
                  style={{
                    background: `conic-gradient(from ${i * 45}deg, transparent 0deg, rgba(147, 112, 219, 0.1) 45deg, transparent 45deg)`,
                    borderRadius: '50%'
                  }}
                />
              ))}

              {/* Center button */}
              <div
                className="absolute inset-0 rounded-full flex items-center justify-center"
                style={{
                  background: 'radial-gradient(circle at 35% 35%, rgba(255,255,255,0.2), rgba(0,0,0,0.4))',
                  boxShadow: 'inset 0 4px 8px rgba(0,0,0,0.5), 0 2px 4px rgba(0,0,0,0.3)'
                }}
              >
                <div
                  className="w-20 h-20 rounded-full flex items-center justify-center text-white font-bold text-2xl cursor-pointer hover:scale-105 transition-transform active:scale-95"
                  style={{
                    background: 'radial-gradient(circle at 30% 30%, rgba(255,255,255,0.3), rgba(100, 100, 100, 0.5))',
                    boxShadow: 'inset 0 2px 8px rgba(0,0,0,0.6), 0 4px 12px rgba(0,0,0,0.4)'
                  }}
                  onClick={handlePlayPause}
                >
                  {isPlaying ? '⏸' : '▶'}
                </div>
              </div>

              {/* Labels */}
              <div className="absolute top-2 left-1/2 transform -translate-x-1/2 text-xs text-slate-400 font-semibold">MENU</div>
              <div className="absolute bottom-2 left-1/2 transform -translate-x-1/2 text-xs text-slate-400 font-semibold">SELECT</div>
            </div>
          </div>

          {/* Bottom bezel */}
          <div className="h-8 bg-gradient-to-b from-slate-800 to-slate-700 border-t border-slate-600"></div>
        </div>

        {/* Brand */}
        <div className="text-center mt-6 text-slate-400 text-sm font-semibold tracking-wider">
          iPod Touch
        </div>
      </div>

      {/* Info */}
      <div className="fixed bottom-4 left-4 right-4 text-center text-slate-400 text-xs">
        <p>Tourne la molette • Tap au centre pour play/pause</p>
      </div>
    </div>
  );
}
