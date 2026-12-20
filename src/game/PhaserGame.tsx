import { useEffect, useRef } from "react";
import { createGame } from "./main";

export default function PhaserGame() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const game = createGame(containerRef.current);
    return () => {
      game.destroy(true);
    };
  }, []);

  return <div ref={containerRef} className="absolute inset-0" />;
}
