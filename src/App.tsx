import { useEffect, useRef, useState, type ReactNode } from "react";
import type Phaser from "phaser";
import PhaserGame from "./game/PhaserGame";
import { pauseSound, playSound, resumeSound, toggleMute } from "./sound/sound";

const LEVELS: Record<number, { world: string; name: string; quest?: string }> = {
  1: {
    world: "MONDE 01 / L'ÉVEIL",
    name: "Le Jardin des synapses",
    quest: "Retrouver ses lunettes",
  },
  2: {
    world: "MONDE 01 / L'ÉVEIL",
    name: "Le Labyrinthe des souvenirs",
  },
};
const LEVEL_NUMBERS = ["01", "02", "03"];

function Key({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-7 min-w-7 items-center justify-center border border-slate-600 bg-slate-900/80 px-2 font-mono text-xs text-slate-200">
      {children}
    </kbd>
  );
}

export default function App() {
  const [started, setStarted] = useState(false);
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [hudVisible, setHudVisible] = useState(false);
  const [level, setLevel] = useState(1);
  const [game, setGame] = useState<Phaser.Game | null>(null);
  const [cutscene, setCutscene] = useState(false);
  const [videoVisible, setVideoVisible] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const info = LEVELS[level] ?? LEVELS[1];

  // Le niveau en cours est envoyé par la scène Phaser.
  useEffect(() => {
    const onLevelChanged = (event: Event) => {
      const detail = (event as CustomEvent<number>).detail;
      if (typeof detail === "number" && LEVELS[detail]) setLevel(detail);
    };
    window.addEventListener("level-changed", onLevelChanged);
    return () => window.removeEventListener("level-changed", onLevelChanged);
  }, []);

  // La scène demande la cinématique des lunettes après la collecte de l'objet.
  useEffect(() => {
    const onCutscene = () => {
      setCutscene(true);
      pauseSound("ambiance");
    };
    window.addEventListener("glasses-cutscene", onCutscene);
    return () => window.removeEventListener("glasses-cutscene", onCutscene);
  }, []);

  // Lance la vidéo de la cinématique (sans son si le navigateur le refuse).
  // La vidéo est déjà préchargée (élément toujours présent dans la page).
  // Entrée progressive : l'écran passe au noir (500 ms), puis la vidéo
  // apparaît en fondu (700 ms) et son volume monte doucement (800 ms).
  useEffect(() => {
    if (!cutscene) return;
    const video = videoRef.current;
    if (!video) return;
    video.pause();
    video.currentTime = 0;
    video.volume = 0;
    let frame = 0;
    const startDelay = window.setTimeout(() => {
      setVideoVisible(true);
      const rampStart = performance.now();
      const ramp = (now: number) => {
        video.volume = Math.min(1, (now - rampStart) / 800);
        if (now - rampStart < 800 && !video.paused) {
          frame = requestAnimationFrame(ramp);
        }
      };
      video
        .play()
        .then(() => {
          frame = requestAnimationFrame(ramp);
        })
        .catch(() => {
          video.muted = true;
          video.volume = 1;
          video.play().catch(() => undefined);
        });
    }, 450);
    return () => {
      window.clearTimeout(startDelay);
      cancelAnimationFrame(frame);
    };
  }, [cutscene]);

  const closeCutscene = () => {
    videoRef.current?.pause();
    setVideoVisible(false);
    setCutscene(false);
    resumeSound("ambiance");
    game?.scene.resume("Level");
  };

  const setPause = (value: boolean) => {
    setPaused(value);
    // La musique d'ambiance s'arrête avec le menu pause et reprend après.
    if (value) pauseSound("ambiance");
    else resumeSound("ambiance");
    if (!game) return;
    if (value) game.scene.pause("Level");
    else game.scene.resume("Level");
  };

  const restartLevel = () => {
    setPaused(false);
    resumeSound("ambiance");
    if (!game) return;
    const scene = game.scene.getScene("Level");
    if (!scene) return;
    scene.scene.resume();
    scene.scene.restart();
  };

  // Le HUD s'affiche 2 s au début, puis seulement quand la souris bouge
  // (et disparaît après 2,5 s sans mouvement).
  useEffect(() => {
    if (!started) return;
    let hideTimer: number | undefined;
    const scheduleHide = (delay: number) => {
      window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => setHudVisible(false), delay);
    };
    setHudVisible(true);
    scheduleHide(2000);
    const onMouseMove = () => {
      setHudVisible(true);
      scheduleHide(2500);
    };
    window.addEventListener("mousemove", onMouseMove);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.clearTimeout(hideTimer);
    };
  }, [started]);

  const showHud = started && (hudVisible || paused);

  // Échap ou P ouvre et ferme le menu pause.
  useEffect(() => {
    if (!started) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (cutscene) return;
      if (event.key === "Escape" || event.key.toLowerCase() === "p") {
        event.preventDefault();
        setPause(!paused);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [started, paused, game, cutscene]);

  return (
    <div className="relative flex h-screen w-screen items-center justify-center overflow-hidden bg-slate-950 text-slate-100">
      <PhaserGame onGame={setGame} />

      {/* Boutons en haut à droite : son et pause */}
      <div
        className={`absolute right-6 top-4 z-20 flex items-center gap-3 transition-opacity duration-300 ${
          showHud || !started ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        <button
          type="button"
          onClick={() => {
            const next = toggleMute();
            setMuted(next);
          }}
          className="rounded-lg bg-slate-800/80 px-3 py-2 text-sm font-medium shadow hover:bg-slate-700"
        >
          {muted ? "Son coupé" : "Son activé"}
        </button>
        {started && (
          <button
            type="button"
            onClick={() => setPause(true)}
            className="flex items-center gap-2 border border-slate-600 bg-[#0b1023]/80 px-4 py-2 font-mono text-xs tracking-[0.2em] text-slate-200 hover:bg-slate-800"
          >
            <span aria-hidden>❚❚</span> PAUSE
          </button>
        )}
      </div>

      {started && (
        <div
          className={`pointer-events-none absolute inset-0 z-10 transition-opacity duration-300 ${
            showHud ? "opacity-85" : "opacity-0"
          }`}
        >
          {/* Affichage du niveau et quête (haut gauche) */}
          <div className="absolute left-6 top-4 select-none">
            <p className="font-mono text-[11px] tracking-[0.2em] text-slate-400">{info.world}</p>
            <h2 className="mt-2 text-3xl font-bold tracking-wide text-slate-100">{info.name}</h2>
            {info.quest && (
              <div className="mt-4 inline-flex items-center gap-2 border border-slate-800 bg-[#0b1023]/90 px-4 py-3">
                <span className="text-amber-300" aria-hidden>
                  ✦
                </span>
                <span className="text-sm text-slate-200">{info.quest}</span>
              </div>
            )}
          </div>

          {/* Avancement des niveaux (haut droite) */}
          <div className="absolute right-6 top-10 flex select-none items-center gap-2 font-mono text-sm tracking-widest">
            {LEVEL_NUMBERS.map((number, index) => (
              <span key={number} className="flex items-center gap-2">
                {index > 0 && <span className="h-px w-8 bg-slate-600" />}
                <span className={index === level - 1 ? "font-bold text-emerald-300" : "text-slate-400"}>
                  {number}
                </span>
              </span>
            ))}
          </div>

          {/* Commandes (bas) */}
          <div className="absolute inset-x-0 bottom-0 select-none border-t border-slate-800/80 bg-[#0b1023]/95 px-6 py-4">
            <div className="flex flex-wrap items-center gap-x-8 gap-y-2 text-sm text-slate-400">
              <span className="flex items-center gap-2">
                <Key>←</Key>
                <Key>→</Key>
                <span>Se déplacer</span>
              </span>
              <span className="flex items-center gap-2">
                <Key>ESPACE</Key>
                <span>Sauter</span>
              </span>
              <span className="flex items-center gap-2">
                <Key>J</Key>
                <span>Slash</span>
              </span>
              <span className="flex items-center gap-2">
                <Key>K</Key>
                <span>Lancer / retour</span>
              </span>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Chaque souvenir retrouvé éclaire un peu plus le chemin.
            </p>
          </div>
        </div>
      )}

      {/* Cinématique des lunettes (après la collecte). L'élément vidéo reste
          toujours dans la page, caché, pour que la vidéo soit préchargée. */}
      <div
        className={`absolute inset-0 z-40 flex items-center justify-center bg-black transition-opacity duration-500 ${
          cutscene ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        <video
          ref={videoRef}
          src="sprites/worldOne/cutscenes/glasses_cutscene.mp4"
          preload="auto"
          className={`h-full w-full object-contain transition-opacity duration-700 ${
            videoVisible ? "opacity-100" : "opacity-0"
          }`}
          playsInline
          onEnded={closeCutscene}
        />
        {cutscene && (
          <button
            type="button"
            onClick={closeCutscene}
            className={`absolute bottom-6 right-6 border border-slate-600 bg-black/70 px-4 py-2 font-mono text-xs tracking-[0.2em] text-slate-200 transition-opacity delay-700 duration-500 hover:bg-slate-800 ${
              videoVisible ? "opacity-100" : "opacity-0"
            }`}
          >
            PASSER
          </button>
        )}
      </div>

      {/* Menu pause */}
      {started && paused && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm">
          <div className="w-80 border border-slate-700 bg-[#0b1023] p-6 text-center shadow-2xl">
            <p className="font-mono text-[11px] tracking-[0.2em] text-slate-400">{info.world}</p>
            <h2 className="mt-2 text-2xl font-bold tracking-[0.25em] text-slate-100">PAUSE</h2>
            <p className="mt-1 text-sm text-slate-400">{info.name}</p>
            <div className="mt-6 flex flex-col gap-3">
              <button
                type="button"
                onClick={() => setPause(false)}
                className="border border-amber-400/70 bg-amber-400/10 px-4 py-2 text-sm font-semibold tracking-widest text-amber-300 hover:bg-amber-400/20"
              >
                Reprendre
              </button>
              <button
                type="button"
                onClick={restartLevel}
                className="border border-slate-600 px-4 py-2 text-sm tracking-widest text-slate-300 hover:bg-slate-800"
              >
                Recommencer le niveau
              </button>
            </div>
            <p className="mt-5 text-xs text-slate-500">Échap ou P pour reprendre</p>
          </div>
        </div>
      )}

      {!started && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-6 bg-slate-950/80 backdrop-blur-sm">
          <h1 className="text-4xl font-bold tracking-tight">Alzheimer Adventure</h1>
          <p className="text-slate-300">Un voyage à travers les souvenirs.</p>
          <button
            type="button"
            onClick={() => {
              game?.registry.set("started", true);
              setStarted(true);
              // La musique démarre au clic sur "Jouer" (le navigateur exige un clic).
              playSound("ambiance");
            }}
            className="rounded-xl bg-amber-400 px-8 py-3 text-lg font-semibold text-slate-900 shadow-lg transition hover:bg-amber-300"
          >
            Jouer
          </button>
        </div>
      )}
    </div>
  );
}
