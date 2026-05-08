"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { socket } from "@/app/lib/socket";
import { cleanupStaleDmTokens, setDmToken } from "@/app/lib/dmTokenStorage";

type Role = "dm" | "player";

export default function Home() {
  const router = useRouter();
  const [role, setRole] = useState<Role>("dm");
  const [playerCode, setPlayerCode] = useState("");
  const [isCreatingRoom, setIsCreatingRoom] = useState(false);

  useEffect(() => {
    cleanupStaleDmTokens();
  }, []);

  const normalizedPlayerCode = useMemo(
    () => playerCode.trim().toUpperCase(),
    [playerCode]
  );

  const canJoin = normalizedPlayerCode.length >= 4;

  const handleCreateDmRoom = () => {
    if (isCreatingRoom) return;
    setIsCreatingRoom(true);

    socket.emit("create-room", (res: { room?: string; dmToken?: string }) => {
      setIsCreatingRoom(false);
      if (!res?.room) return;

      if (res.dmToken) {
        setDmToken(res.room, res.dmToken);
      }
      router.push(`/room/${res.room}`);
    });
  };

  return (
    <main className="min-h-screen bg-gradient-to-b from-amber-50 via-orange-50 to-rose-100 px-4 py-10 text-zinc-900">
      <div className="mx-auto w-full max-w-4xl">
        <header className="mb-8 text-center">
          <h1 className="text-4xl font-black tracking-tight sm:text-5xl">
            Battlemap Lobby
          </h1>
          <p className="mt-3 text-base text-zinc-700 sm:text-lg">
            Choose your role, create or enter a room code, and jump in.
          </p>
        </header>

        <section className="rounded-3xl border border-orange-200/80 bg-white/80 p-4 shadow-xl shadow-orange-200/40 backdrop-blur sm:p-6">
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setRole("dm")}
              className={`rounded-2xl border px-4 py-3 text-left transition ${
                role === "dm"
                  ? "border-orange-500 bg-orange-100"
                  : "border-zinc-200 bg-white hover:border-orange-300"
              }`}
            >
              <p className="text-sm font-semibold uppercase tracking-wide text-orange-700">
                Dungeon Master
              </p>
              <p className="mt-1 text-sm text-zinc-700">
                Generate a room and host the session.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setRole("player")}
              className={`rounded-2xl border px-4 py-3 text-left transition ${
                role === "player"
                  ? "border-orange-500 bg-orange-100"
                  : "border-zinc-200 bg-white hover:border-orange-300"
              }`}
            >
              <p className="text-sm font-semibold uppercase tracking-wide text-orange-700">
                Player
              </p>
              <p className="mt-1 text-sm text-zinc-700">
                Enter an existing room code to join.
              </p>
            </button>
          </div>

          {role === "dm" ? (
            <div className="mt-6 rounded-2xl border border-orange-200 bg-orange-50 p-4 sm:p-5">
              <p className="text-sm text-zinc-700">
                Create a new room as DM. The server will generate a secure room code.
              </p>

              <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                <button
                  type="button"
                  onClick={handleCreateDmRoom}
                  disabled={isCreatingRoom}
                  className="rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-700"
                >
                  {isCreatingRoom ? "Creating Room..." : "Create and Enter as DM"}
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-6 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 sm:p-5">
              <label
                htmlFor="room-code"
                className="text-xs font-semibold uppercase tracking-widest text-zinc-700"
              >
                Enter Room Code
              </label>
              <input
                id="room-code"
                value={playerCode}
                onChange={(e) => setPlayerCode(e.target.value.replace(/\s/g, ""))}
                placeholder="AB12CD"
                maxLength={10}
                className="mt-2 w-full rounded-xl border border-zinc-300 bg-white px-4 py-3 text-lg font-bold uppercase tracking-[0.12em] outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-200"
              />

              <button
                type="button"
                disabled={!canJoin}
                onClick={() => router.push(`/room/${normalizedPlayerCode}`)}
                className="mt-4 rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-700 disabled:cursor-not-allowed disabled:bg-zinc-300"
              >
                Join Room
              </button>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
