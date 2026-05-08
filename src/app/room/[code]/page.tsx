"use client";


import { use, useEffect, useState } from "react";
import { socket } from "@/app/lib/socket";
import MapCanvas from "@/components/MapCanvas";
import {
  cleanupStaleDmTokens,
  getDmToken,
  removeDmToken,
} from "@/app/lib/dmTokenStorage";

export default function RoomPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = use(params);
  const [players, setPlayers] = useState({});
  const [backgroundImage, setBackgroundImage] = useState<string | null>(null);
  const [gridSize, setGridSize] = useState(50);
  const [isDm, setIsDm] = useState(false);
  const [playerName, setPlayerName] = useState("");
  const [showNamePrompt, setShowNamePrompt] = useState(false);
  const [readyToJoin, setReadyToJoin] = useState(false);

  useEffect(() => {
    const dmToken = getDmToken(code);
    if (dmToken) {
      setShowNamePrompt(false);
      setReadyToJoin(true);
      return;
    }

    const savedName = sessionStorage.getItem(`player-name:${code}`) || "";
    setPlayerName(savedName);

    if (savedName.trim()) {
      setShowNamePrompt(false);
      setReadyToJoin(true);
    } else {
      setShowNamePrompt(true);
      setReadyToJoin(false);
    }
  }, [code]);

  useEffect(() => {
    if (!readyToJoin) return;

    cleanupStaleDmTokens();
    const dmToken = getDmToken(code);
    const joinName = dmToken ? undefined : playerName.trim();

    // Join room
    socket.emit("join-room", { room: code, dmToken, name: joinName });

    // Listen for room updates
    socket.on("room-state", (room) => {
      setPlayers(room.players);
      setBackgroundImage(room.background ?? null);
      setGridSize(room.gridSize ?? 50);
    });

    socket.on("join-room-result", (result) => {
      if (result.room !== code) return;
      setIsDm(!!result.isDm);

      // Token exists but server did not accept DM role; remove stale token.
      if (dmToken && !result.isDm) {
        removeDmToken(code);
      }
    });

    const HEARTBEAT_INTERVAL_MS = 14 * 60 * 1000;
    let heartbeatTimer: number | null = null;

    if (dmToken) {
      socket.emit("room-heartbeat", { room: code, ts: Date.now() });
      heartbeatTimer = window.setInterval(() => {
        socket.emit("room-heartbeat", { room: code, ts: Date.now() });
      }, HEARTBEAT_INTERVAL_MS);
    }

    return () => {
      if (heartbeatTimer !== null) {
        window.clearInterval(heartbeatTimer);
      }
      socket.emit("leave-room", { room: code });
      socket.off("room-state");
      socket.off("join-room-result");
    };

  }, [code, playerName, readyToJoin]);

  const handleConfirmName = () => {
    const cleaned = playerName.trim();
    if (!cleaned) return;
    sessionStorage.setItem(`player-name:${code}`, cleaned);
    setPlayerName(cleaned);
    setShowNamePrompt(false);
    setReadyToJoin(true);
  };

  return (
    <div className="relative">
      {showNamePrompt ? (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/35 p-4">
          <div className="w-full max-w-md rounded-xl border border-zinc-200 bg-white p-5 shadow-2xl">
            <h2 className="text-lg font-bold text-zinc-900">Choose Your Name</h2>
            <p className="mt-1 text-sm text-zinc-600">
              This name will be shown above your token.
            </p>
            <input
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleConfirmName();
              }}
              maxLength={24}
              placeholder="Ex: Aria"
              className="mt-4 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-200"
              autoFocus
            />
            <button
              type="button"
              onClick={handleConfirmName}
              disabled={!playerName.trim()}
              className="mt-4 rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-zinc-300"
            >
              Join Room
            </button>
          </div>
        </div>
      ) : null}

      <MapCanvas
        players={players}
        roomCode={code}
        isDm={isDm}
        backgroundImage={backgroundImage}
        gridSize={gridSize}
      />
    </div>
  );
}