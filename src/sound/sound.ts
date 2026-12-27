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

export function toggleMute(): boolean {
  muted = !muted;
  Howler.mute(muted);
  return muted;
}

// Sons du jeu.
registerSound("jump", ["audio/jump.wav"]);
// Musique d'ambiance en boucle.
registerSound("ambiance", ["audio/background_ambiant.wav"], true);
