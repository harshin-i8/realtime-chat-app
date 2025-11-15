// backend/server.js

const express = require("express");
const http = require("http");
const cors = require("cors");
const { Server } = require("socket.io");

// socket.id -> { username, room }
let users = {};

// room -> [ { id, sender, text, time, room, status?, seenBy? } ]
let chatHistory = {};

// messageId -> senderUsername (for seen status)
let messageSenders = {};

// messageId -> Set of usernames who have seen it
let messageSeenBy = {};

const app = express();
app.use(cors());

// Simple test route so you can check server in browser
app.get("/", (req, res) => {
  res.send("Socket server running");
});

const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    // 🔴 THIS WAS ONLY 5173 BEFORE
    // ✅ NOW ALLOW 5173 AND 5174 (your current Vite port)
    origin: ["http://localhost:5173", "http://localhost:5174"],
    methods: ["GET", "POST"],
  },
});

// helpers
function getUsernamesInRoom(room) {
  return Object.values(users)
    .filter((u) => u.room === room)
    .map((u) => u.username);
}

function addToHistory(room, message) {
  if (!chatHistory[room]) chatHistory[room] = [];
  chatHistory[room].push(message);
  if (chatHistory[room].length > 100) {
    chatHistory[room].shift();
  }
}

io.on("connection", (socket) => {
  console.log("New client connected:", socket.id);

  // JOIN
  socket.on("join", ({ username, room }) => {
    if (!username) return;
    if (!room) room = "general";

    users[socket.id] = { username, room };
    socket.join(room);

    console.log(`${username} joined room: ${room}`);

    // send history of that room
    if (chatHistory[room]) {
      socket.emit("history", chatHistory[room]);
    }

    // user list for this room
    io.to(room).emit("userList", getUsernamesInRoom(room));

    // system join message
    const joinMsg = {
      id: `sys-join-${Date.now()}-${socket.id}`,
      sender: "System",
      text: `${username} joined the chat`,
      time: new Date().toISOString(),
      room,
    };
    addToHistory(room, joinMsg);
    io.to(room).emit("message", joinMsg);
  });

  // CHAT MESSAGE
  socket.on("chatMessage", ({ id, text }) => {
    const user = users[socket.id];
    if (!user) return;

    const { username, room } = user;
    const trimmed = String(text || "").trim();
    if (!trimmed) return;

    const msg = {
      id,
      sender: username,
      text: trimmed,
      time: new Date().toISOString(),
      room,
      seenBy: [], // initially no one has seen it
    };

    messageSenders[id] = username;
    messageSeenBy[id] = new Set(); // init seen set

    addToHistory(room, msg);
    io.to(room).emit("message", msg);
  });

  // TYPING
  socket.on("typing", (isTyping) => {
    const user = users[socket.id];
    if (!user) return;
    const { username, room } = user;
    socket.to(room).emit("userTyping", { username, isTyping });
  });

  // CHANGE NAME
  socket.on("changeName", (newName) => {
    const user = users[socket.id];
    if (!user) return;

    const trimmed = String(newName || "").trim();
    if (!trimmed) return;

    const { room } = user;
    const old = user.username;
    user.username = trimmed;

    io.to(room).emit("userList", getUsernamesInRoom(room));

    const renameMsg = {
      id: `sys-rename-${Date.now()}-${socket.id}`,
      sender: "System",
      text: `${old} is now ${trimmed}`,
      time: new Date().toISOString(),
      room,
    };
    addToHistory(room, renameMsg);
    io.to(room).emit("message", renameMsg);
  });

  // MESSAGE SEEN (per-user)
  socket.on("messageSeen", (messageId) => {
    const viewer = users[socket.id];
    if (!viewer) return;

    const viewerName = viewer.username;
    const senderName = messageSenders[messageId];
    if (!senderName) return;

    const room = viewer.room;

    // init if not present
    if (!messageSeenBy[messageId]) {
      messageSeenBy[messageId] = new Set();
    }

    const seenSet = messageSeenBy[messageId];

    // already seen → nothing to do
    if (seenSet.has(viewerName)) return;

    // add viewer
    seenSet.add(viewerName);

    // update stored history with full seen list
    if (chatHistory[room]) {
      const msg = chatHistory[room].find((m) => m.id === messageId);
      if (msg) {
        msg.seenBy = Array.from(seenSet);
      }
    }

    // notify sender sockets (for tick color)
    Object.entries(users).forEach(([sid, u]) => {
      if (u.username === senderName && u.room === room) {
        io.to(sid).emit("messageStatusUpdate", {
          id: messageId,
          status: "seen",
        });
      }
    });

    // notify everyone in room with full seen-by list
    io.to(room).emit("messageSeenUpdate", {
      id: messageId,
      seenBy: Array.from(seenSet),
    });
  });

  // DISCONNECT
  socket.on("disconnect", () => {
    const user = users[socket.id];
    if (!user) {
      console.log("Client disconnected, no user:", socket.id);
      return;
    }

    const { username, room } = user;
    console.log("Client disconnected:", socket.id, username, room);

    delete users[socket.id];

    io.to(room).emit("userList", getUsernamesInRoom(room));

    const leaveMsg = {
      id: `sys-leave-${Date.now()}-${socket.id}`,
      sender: "System",
      text: `${username} left the chat`,
      time: new Date().toISOString(),
      room,
    };
    addToHistory(room, leaveMsg);
    io.to(room).emit("message", leaveMsg);
  });
});

const PORT = 4000;
server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
