import { Howl, Howler } from "howler";

/** Registre central des sons du jeu (Howler.js). */
export const sounds: Record<string, Howl> = {};
let muted = false;

export function registerSound(key: string, src: string[], loop = false) {
  sounds[key] = new Howl({ src, loop });
}

export function playSound(key: string) {
  sounds[key]?.play();
}

// Met un son en pause (la position est gardée).
export function pauseSound(key: string) {
  sounds[key]?.pause();
}

// Relance un son en pause, sans le relancer s'il joue déjà.
export function resumeSound(key: string) {
  const sound = sounds[key];
  if (sound && !sound.playing()) sound.play();
}

export function toggleMute(): boolean {
  muted = !muted;
  Howler.mute(muted);
  return muted;
}

// Sons du jeu.
registerSound("jump", ["audio/jump.wav"]);
// Musique d'ambiance en boucle : fichiers compressés (ogg puis mp3 selon le
// navigateur). On utilise l'élément audio HTML5 pour que la lecture démarre
// pendant le téléchargement au lieu d'attendre tout le fichier.
sounds["ambiance"] = new Howl({
  src: ["audio/background_ambiant.ogg", "audio/background_ambiant.mp3"],
  loop: true,
  html5: true,
  preload: true,
});
