import { useEffect, useRef } from "react";
import type Phaser from "phaser";
import { createGame } from "./main";

export default function PhaserGame({
  onGame,
}: {
  onGame?: (game: Phaser.Game | null) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const game = createGame(containerRef.current);
    onGame?.(game);
    return () => {
      onGame?.(null);
      game.destroy(true);
    };
  }, [onGame]);

  return <div ref={containerRef} className="absolute inset-0" />;
}
