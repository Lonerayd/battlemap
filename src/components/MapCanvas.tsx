"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Stage, Layer, Circle, Group, Image as KonvaImage, Text } from "react-konva";
import type { KonvaEventObject } from "konva/lib/Node";
import { socket } from "@/app/lib/socket";
import Grid from "@/components/Grid";

type Rect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function snapToGrid(value: number, origin: number, gridSize: number) {
  return origin + Math.round((value - origin) / gridSize) * gridSize;
}

type Player = {
  id: string;
  name?: string;
  x: number;
  y: number;
  color: string;
};

type TokenDraft = {
  name: string;
  color: string;
  count: number;
};

export default function MapCanvas({
  players,
  roomCode,
  isDm,
  backgroundImage,
  gridSize,
}: {
  players: Record<string, Player>;
  roomCode: string;
  isDm: boolean;
  backgroundImage: string | null;
  gridSize: number;
}) {
  const [dimensions, setDimensions] = useState({ width: 800, height: 600 });
  const [renderPlayers, setRenderPlayers] =
    useState<Record<string, Player>>(players);
  const [dmPanelOpen, setDmPanelOpen] = useState(true);
  const [copied, setCopied] = useState(false);
  const [gridGapInput, setGridGapInput] = useState(String(gridSize));
  const [tokenDraft, setTokenDraft] = useState<TokenDraft>({
    name: "Goblin",
    color: "#ef4444",
    count: 1,
  });
  const [placementMode, setPlacementMode] = useState(false);
  const [removeMode, setRemoveMode] = useState(false);
  const [backgroundElement, setBackgroundElement] =
    useState<HTMLImageElement | null>(null);
  const renderPlayersRef = useRef<Record<string, Player>>(players);
  const animationFrameRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const updateDimensions = () => {
      setDimensions({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    };

    updateDimensions();
    window.addEventListener("resize", updateDimensions);
    return () => window.removeEventListener("resize", updateDimensions);
  }, []);

  useEffect(() => {
    renderPlayersRef.current = renderPlayers;
  }, [renderPlayers]);

  useEffect(() => {
    setGridGapInput(String(gridSize));
  }, [gridSize]);

  useEffect(() => {
    if (!backgroundImage) {
      setBackgroundElement(null);
      return;
    }

    const img = new window.Image();
    img.onload = () => setBackgroundElement(img);
    img.src = backgroundImage;
  }, [backgroundImage]);

  useEffect(() => {
    const durationMs = 180;
    const from = renderPlayersRef.current;
    const to = players;

    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current);
    }

    const start = performance.now();

    const step = (now: number) => {
      const t = Math.min((now - start) / durationMs, 1);
      const eased = 1 - Math.pow(1 - t, 3);

      const next: Record<string, Player> = {};
      for (const [id, target] of Object.entries(to)) {
        const source = from[id] ?? target;
        next[id] = {
          ...target,
          x: source.x + (target.x - source.x) * eased,
          y: source.y + (target.y - source.y) * eased,
        };
      }

      setRenderPlayers(next);

      if (t < 1) {
        animationFrameRef.current = requestAnimationFrame(step);
      } else {
        animationFrameRef.current = null;
      }
    };

    animationFrameRef.current = requestAnimationFrame(step);

    return () => {
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
    };
  }, [players]);

  const mapRect: Rect = useMemo(() => {
    if (!backgroundElement || !backgroundElement.naturalWidth || !backgroundElement.naturalHeight) {
      return {
        x: 0,
        y: 0,
        width: dimensions.width,
        height: dimensions.height,
      };
    }

    const imageRatio = backgroundElement.naturalWidth / backgroundElement.naturalHeight;
    const stageRatio = dimensions.width / dimensions.height;

    if (imageRatio > stageRatio) {
      const width = dimensions.width;
      const height = width / imageRatio;
      return {
        x: 0,
        y: (dimensions.height - height) / 2,
        width,
        height,
      };
    }

    const height = dimensions.height;
    const width = height * imageRatio;
    return {
      x: (dimensions.width - width) / 2,
      y: 0,
      width,
      height,
    };
  }, [backgroundElement, dimensions.height, dimensions.width]);

  const handleDragEnd = (id: string, e: KonvaEventObject<DragEvent>) => {
    const snappedX = snapToGrid(e.target.x(), mapRect.x, gridSize);
    const snappedY = snapToGrid(e.target.y(), mapRect.y, gridSize);
    const x = clamp(snappedX, mapRect.x, mapRect.x + mapRect.width);
    const y = clamp(snappedY, mapRect.y, mapRect.y + mapRect.height);

    // Keep visual node aligned to snapped coordinate immediately.
    e.target.position({ x, y });

    // Optimistic local update so the dragged token does not snap back.
    setRenderPlayers((prev) => {
      const token = prev[id];
      if (!token) return prev;
      return {
        ...prev,
        [id]: { ...token, x, y },
      };
    });

    socket.emit("move-token", {
      room: roomCode,
      id,
      x,
      y,
    });
  };

  const handleBackgroundFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const imageData = typeof reader.result === "string" ? reader.result : "";
      if (!imageData) return;

      socket.emit("set-background", {
        room: roomCode,
        imageData,
      });
    };
    reader.readAsDataURL(file);

    e.target.value = "";
  };

  const clearBackground = () => {
    socket.emit("set-background", {
      room: roomCode,
      imageData: "",
    });
  };

  const updateGridSize = (next: number) => {
    const normalized = clamp(Math.round(next), 10, 200);
    socket.emit("set-grid-size", {
      room: roomCode,
      gridSize: normalized,
    });
  };

  const armPlacement = () => {
    if (!tokenDraft.name.trim()) return;
    setRemoveMode(false);
    setPlacementMode(true);
  };

  const cancelPlacement = () => {
    setPlacementMode(false);
  };

  const toggleRemoveMode = () => {
    setPlacementMode(false);
    setRemoveMode((prev) => !prev);
  };

  const copyRoomCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      setCopied(false);
    }
  };

  const handleStageMouseDown = (e: KonvaEventObject<MouseEvent>) => {
    if (!isDm || !placementMode) return;
    if (e.target !== e.target.getStage()) return;

    const pointer = e.target.getStage()?.getPointerPosition();
    if (!pointer) return;

    const snappedX = snapToGrid(pointer.x, mapRect.x, gridSize);
    const snappedY = snapToGrid(pointer.y, mapRect.y, gridSize);
    const x = clamp(snappedX, mapRect.x, mapRect.x + mapRect.width);
    const y = clamp(snappedY, mapRect.y, mapRect.y + mapRect.height);

    socket.emit("spawn-tokens", {
      room: roomCode,
      name: tokenDraft.name.trim(),
      color: tokenDraft.color,
      count: tokenDraft.count,
      x,
      y,
    });

    setPlacementMode(false);
  };

  const handleTokenClick = (id: string) => {
    if (!isDm || !removeMode) return;
    if (!id.startsWith("dm-")) return;

    socket.emit("remove-token", {
      room: roomCode,
      tokenId: id,
    });
  };

  return (
    <div className="relative">
      {isDm ? (
        <div className="absolute right-3 top-3 z-10 w-64 rounded-lg border border-zinc-300 bg-white/95 p-3 shadow-lg">
          <button
            type="button"
            onClick={() => setDmPanelOpen((prev) => !prev)}
            className="flex w-full items-center justify-between text-left text-sm font-bold text-zinc-800"
          >
            <span>DM Actions</span>
            <span>{dmPanelOpen ? "Hide" : "Show"}</span>
          </button>

          {dmPanelOpen ? (
            <div className="mt-3 flex flex-col gap-2">
              <div className="rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-zinc-600">
                  Room Code
                </p>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <p className="text-base font-black tracking-[0.16em] text-zinc-900">
                    {roomCode}
                  </p>
                  <button
                    type="button"
                    onClick={copyRoomCode}
                    className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs font-semibold text-zinc-800"
                  >
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleBackgroundFile}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-semibold text-zinc-800"
              >
                Upload Background
              </button>
              <button
                type="button"
                onClick={clearBackground}
                className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-semibold text-zinc-800"
              >
                Clear Background
              </button>

              <div className="rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-zinc-600">
                  Grid Gap
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <input
                    type="range"
                    min={10}
                    max={200}
                    value={gridSize}
                    onChange={(e) => updateGridSize(Number(e.target.value))}
                    className="w-full"
                  />
                  <input
                    type="number"
                    min={10}
                    max={200}
                    value={gridGapInput}
                    onChange={(e) => setGridGapInput(e.target.value)}
                    onBlur={() => updateGridSize(Number(gridGapInput))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        updateGridSize(Number(gridGapInput));
                      }
                    }}
                    className="w-16 rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm text-zinc-800"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-zinc-600">
                  Spawn Token
                </p>
                <button
                  type="button"
                  onClick={armPlacement}
                  className={`mt-2 flex items-center gap-3 rounded-lg border px-3 py-2 text-left ${
                    placementMode
                      ? "border-orange-500 bg-orange-100"
                      : "border-zinc-300 bg-white"
                  }`}
                >
                  <span
                    className="block h-8 w-8 rounded-full border border-zinc-300"
                    style={{ backgroundColor: tokenDraft.color }}
                  />
                  <span className="flex-1">
                    <span className="block text-sm font-semibold text-zinc-900">
                      {tokenDraft.name || "Token"}
                    </span>
                    <span className="block text-xs text-zinc-600">
                      Click map to place {tokenDraft.count}
                    </span>
                  </span>
                </button>

                <div className="mt-3 flex flex-col gap-2">
                  <input
                    type="text"
                    value={tokenDraft.name}
                    onChange={(e) =>
                      setTokenDraft((prev) => ({ ...prev, name: e.target.value }))
                    }
                    maxLength={24}
                    placeholder="Token name"
                    className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-800"
                  />
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={tokenDraft.color}
                      onChange={(e) =>
                        setTokenDraft((prev) => ({ ...prev, color: e.target.value }))
                      }
                      className="h-10 w-12 rounded border border-zinc-300 bg-white p-1"
                    />
                    <input
                      type="number"
                      min={1}
                      max={25}
                      value={tokenDraft.count}
                      onChange={(e) =>
                        setTokenDraft((prev) => ({
                          ...prev,
                          count: clamp(Number(e.target.value) || 1, 1, 25),
                        }))
                      }
                      className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-800"
                    />
                  </div>
                  {placementMode ? (
                    <button
                      type="button"
                      onClick={cancelPlacement}
                      className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm font-semibold text-zinc-800"
                    >
                      Cancel Placement
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-zinc-600">
                  Remove DM Tokens
                </p>
                <button
                  type="button"
                  onClick={toggleRemoveMode}
                  className={`mt-2 w-full rounded-md border px-3 py-2 text-sm font-semibold ${
                    removeMode
                      ? "border-red-500 bg-red-100 text-red-700"
                      : "border-zinc-300 bg-white text-zinc-800"
                  }`}
                >
                  {removeMode ? "Exit Remove Mode" : "Enter Remove Mode"}
                </button>
                {removeMode ? (
                  <p className="mt-2 rounded-md border border-red-200 bg-red-50 px-2 py-1 text-xs text-red-700">
                    Click a DM-spawned token on the map to remove it.
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      <Stage
        width={dimensions.width}
        height={dimensions.height}
        onMouseDown={handleStageMouseDown}
        style={{ cursor: placementMode ? "crosshair" : "default" }}
      >
        <Layer listening={false}>
          {backgroundElement ? (
            <KonvaImage
              image={backgroundElement}
              x={mapRect.x}
              y={mapRect.y}
              width={mapRect.width}
              height={mapRect.height}
            />
          ) : null}
          <Grid
            x={mapRect.x}
            y={mapRect.y}
            width={mapRect.width}
            height={mapRect.height}
            cellSize={gridSize}
          />
        </Layer>

        <Layer>
          {Object.values(renderPlayers).map((player) => (
            <Group key={player.id}>
              <Text
                x={player.x - 45}
                y={player.y - 34}
                width={90}
                align="center"
                text={player.name || "Player"}
                fontSize={12}
                fontStyle="bold"
                fill="#ffff"
                shadowColor="#111111"
                shadowBlur={4}
                shadowOffset={{ x: 2, y: 2 }}
                shadowOpacity={0.5}
                listening={false}
              />
              <Circle
                x={player.x}
                y={player.y}
                radius={20}
                fill={player.color}
                draggable
                onClick={() => handleTokenClick(player.id)}
                dragBoundFunc={(pos) => ({
                  x: clamp(pos.x, mapRect.x, mapRect.x + mapRect.width),
                  y: clamp(pos.y, mapRect.y, mapRect.y + mapRect.height),
                })}
                onDragEnd={(e) => handleDragEnd(player.id, e)}
              />
            </Group>
          ))}
        </Layer>
      </Stage>
    </div>
  );
}