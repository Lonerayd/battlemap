require("dotenv").config();

const { createServer } = require("http");
const crypto = require("crypto");
const next = require("next");
const { Server } = require("socket.io");

const rooms = {}; // In-memory store for rooms and their states

function generateRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function snapToGrid(value, gridSize) {
  return Math.round(value / gridSize) * gridSize;
}

// Returns a spawn position near (100, 100) that isn't too close to existing players
function getSafeSpawn(existingPlayers, minDist = 80, maxAttempts = 20) {
  const BASE = { x: 100, y: 100 };
  if (Object.keys(existingPlayers).length === 0) return BASE;

  const padding = 50;
  const spread = 300; // max distance from (100, 100) to try
  for (let i = 0; i < maxAttempts; i++) {
    const angle = Math.random() * 2 * Math.PI;
    const dist = minDist + Math.random() * (spread - minDist);
    const candidate = {
      x: Math.max(padding, BASE.x + Math.cos(angle) * dist),
      y: Math.max(padding, BASE.y + Math.sin(angle) * dist),
    };
    const tooClose = Object.values(existingPlayers).some((p) => {
      const dx = p.x - candidate.x;
      const dy = p.y - candidate.y;
      return Math.sqrt(dx * dx + dy * dy) < minDist;
    });
    if (!tooClose) return candidate;
  }
  // Fallback if no safe spot found
  return BASE;
}

function getSafeSpawnNearPoint(existingPlayers, origin, gridSize, minDist = 40, maxAttempts = 40) {
  const baseX = snapToGrid(origin.x, gridSize);
  const baseY = snapToGrid(origin.y, gridSize);
  const rings = [0, 1, 2, 3, 4, 5, 6];

  const candidates = [];
  for (const ring of rings) {
    if (ring === 0) {
      candidates.push({ x: baseX, y: baseY });
      continue;
    }

    for (let dx = -ring; dx <= ring; dx++) {
      for (let dy = -ring; dy <= ring; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        candidates.push({
          x: baseX + dx * gridSize,
          y: baseY + dy * gridSize,
        });
      }
    }
  }

  for (const candidate of candidates.slice(0, maxAttempts)) {
    const tooClose = Object.values(existingPlayers).some((p) => {
      const dx = p.x - candidate.x;
      const dy = p.y - candidate.y;
      return Math.sqrt(dx * dx + dy * dy) < minDist;
    });
    if (!tooClose) return candidate;
  }

  return {
    x: clamp(baseX, 0, Number.MAX_SAFE_INTEGER),
    y: clamp(baseY, 0, Number.MAX_SAFE_INTEGER),
  };
}

const dev = process.env.NODE_ENV !== "production";
const app = next({ dev });
const handler = app.getRequestHandler();

const PORT = process.env.PORT || 3000;

app.prepare().then(() => {
  const httpServer = createServer(handler);

  const io = new Server(httpServer, {
    cors: {
      origin: process.env.CLIENT_URL,
    },
  });

  io.on("connection", (socket) => {
    console.log("User connected");

    const removeFromRoom = (room) => {
      if (!room || !rooms[room]) return;

      if (rooms[room].dmId === socket.id) {
        rooms[room].dmId = null;
      }

      delete rooms[room].players[socket.id];

      if (
        Object.keys(rooms[room].players).length === 0 &&
        !rooms[room].dmId
      ) {
        delete rooms[room];
        return;
      }

      io.to(room).emit("room-state", rooms[room]);
    };

   socket.on("create-room", (ack) => {
  let roomCode = generateRoomCode();
  while (rooms[roomCode]) {
    roomCode = generateRoomCode();
  }

  const dmToken = crypto.randomBytes(24).toString("hex");

  rooms[roomCode] = {
    players: {},
    background: null,
    dmId: socket.id,
    dmToken,
    gridSize: 50,
  };

  if (typeof ack === "function") {
    ack({ room: roomCode, dmToken });
  }
});

  socket.on("join-room", (payload) => {
  const room = typeof payload === "string" ? payload : payload?.room;
  const dmToken = typeof payload === "object" ? payload?.dmToken : null;
  const requestedName = typeof payload === "object" ? payload?.name : null;
  if (!room) return;

  socket.join(room);

  // Create room if missing
  if (!rooms[room]) {
    rooms[room] = {
      players: {},
      background: null,
      dmId: dmToken ? socket.id : null,
      dmToken: dmToken || null,
      gridSize: 50,
    };
  }

  const isDmJoin =
    !!rooms[room].dmToken && dmToken === rooms[room].dmToken;

  if (isDmJoin) {
    rooms[room].dmId = socket.id;
  }

  // Only non-DM sockets get tokens.
  if (!isDmJoin && rooms[room].dmId !== socket.id && !rooms[room].players[socket.id]) {
    const cleanName =
      typeof requestedName === "string" && requestedName.trim().length > 0
        ? requestedName.trim().slice(0, 24)
        : `Player ${Object.keys(rooms[room].players).length + 1}`;

    const spawn = getSafeSpawn(rooms[room].players);
    rooms[room].players[socket.id] = {
      id: socket.id,
      name: cleanName,
      x: spawn.x,
      y: spawn.y,
      color: "#" + Math.floor(
        Math.random() * 16777215
      ).toString(16),
    };
  }

  // Send updated room state
  io.to(room).emit(
    "room-state",
    rooms[room]
  );

  socket.emit("join-room-result", {
    room,
    isDm: rooms[room].dmId === socket.id,
  });

});

    socket.on("leave-room", (payload) => {
      const room = typeof payload === "string" ? payload : payload?.room;
      if (!room) return;

      removeFromRoom(room);
      socket.leave(room);
    });

    socket.on("room-heartbeat", (data) => {
      const room = data?.room;
      if (!room || !rooms[room]) return;

      // Accept heartbeat only from sockets that belong to the room.
      const isDm = rooms[room].dmId === socket.id;
      const isPlayer = !!rooms[room].players[socket.id];
      if (!isDm && !isPlayer) return;

      // Optional ack confirms the keepalive reached the server.
      socket.emit("room-heartbeat-ack", {
        room,
        serverTime: Date.now(),
      });
    });

    socket.on("set-background", (data) => {
      const room = data?.room;
      const imageData = data?.imageData;
      if (!room || !rooms[room]) return;
      if (rooms[room].dmId !== socket.id) return;
      if (typeof imageData !== "string") return;

      rooms[room].background = imageData || null;
      io.to(room).emit("room-state", rooms[room]);
    });

    socket.on("set-grid-size", (data) => {
      const room = data?.room;
      const gridSizeRaw = data?.gridSize;
      if (!room || !rooms[room]) return;
      if (rooms[room].dmId !== socket.id) return;

      const gridSize = Math.max(10, Math.min(200, Number(gridSizeRaw) || 50));
      rooms[room].gridSize = gridSize;
      io.to(room).emit("room-state", rooms[room]);
    });

    socket.on("spawn-tokens", (data) => {
      const room = data?.room;
      if (!room || !rooms[room]) return;
      if (rooms[room].dmId !== socket.id) return;

      const name =
        typeof data?.name === "string" && data.name.trim()
          ? data.name.trim().slice(0, 24)
          : "Token";
      const color =
        typeof data?.color === "string" && /^#([0-9a-fA-F]{6})$/.test(data.color)
          ? data.color
          : "#ef4444";
      const count = clamp(Number(data?.count) || 1, 1, 25);
      const origin = {
        x: Number(data?.x) || 0,
        y: Number(data?.y) || 0,
      };
      const gridSize = rooms[room].gridSize || 50;
      const minDist = Math.max(30, Math.floor(gridSize * 0.75));

      for (let index = 0; index < count; index++) {
        const spawn = getSafeSpawnNearPoint(
          rooms[room].players,
          origin,
          gridSize,
          minDist
        );

        const tokenId = `dm-${crypto.randomBytes(8).toString("hex")}`;
        rooms[room].players[tokenId] = {
          id: tokenId,
          name: count === 1 ? name : `${name} ${index + 1}`,
          x: spawn.x,
          y: spawn.y,
          color,
        };
      }

      io.to(room).emit("room-state", rooms[room]);
    });

    socket.on("remove-token", (data) => {
      const room = data?.room;
      const tokenId = data?.tokenId;
      if (!room || !tokenId || !rooms[room]) return;
      if (rooms[room].dmId !== socket.id) return;

      // DM can only remove DM-spawned tokens.
      if (typeof tokenId !== "string" || !tokenId.startsWith("dm-")) return;
      if (!rooms[room].players[tokenId]) return;

      delete rooms[room].players[tokenId];
      io.to(room).emit("room-state", rooms[room]);
    });

    socket.on("move-token", (data) => {
      const room = data.room;
      if (!rooms[room] || !rooms[room].players[data.id]) return;

      // Persist movement so future room-state broadcasts keep latest positions
      rooms[room].players[data.id].x = data.x;
      rooms[room].players[data.id].y = data.y;

      // Broadcast the authoritative full room state
      io.to(room).emit("room-state", rooms[room]);
    });

    socket.on("disconnect", () => {
      for (const room in rooms) {
        removeFromRoom(room);
      }
    });
  });

  httpServer.listen(PORT, () => {
    console.log(`Server running on ${PORT}`);
  });
});