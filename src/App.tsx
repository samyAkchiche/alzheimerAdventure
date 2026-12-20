import { useState } from "react";
import PhaserGame from "./game/PhaserGame";
import { toggleMute } from "./sound/sound";

export default function App() {
  const [started, setStarted] = useState(false);
  const [muted, setMuted] = useState(false);

  return (
    <div className="relative flex h-screen w-screen items-center justify-center overflow-hidden bg-slate-950 text-slate-100">
      <PhaserGame />

      {/* UI React hors gameplay */}
      <button
        type="button"
        onClick={() => {
          const next = toggleMute();
          setMuted(next);
        }}
        className="absolute right-4 top-4 z-20 rounded-lg bg-slate-800/80 px-3 py-2 text-sm font-medium shadow hover:bg-slate-700"
      >
        {muted ? "Son coupé" : "Son activé"}
      </button>

      {!started && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-6 bg-slate-950/80 backdrop-blur-sm">
          <h1 className="text-4xl font-bold tracking-tight">Alzheimer Adventure</h1>
          <p className="text-slate-300">Un voyage à travers les souvenirs.</p>
          <button
            type="button"
            onClick={() => setStarted(true)}
            className="rounded-xl bg-amber-400 px-8 py-3 text-lg font-semibold text-slate-900 shadow-lg transition hover:bg-amber-300"
          >
            Jouer
          </button>
        </div>
      )}
    </div>
  );
}
