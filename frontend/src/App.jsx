import { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import {
  FiSend,
  FiUsers,
  FiMessageCircle,
  FiMoon,
  FiSun,
  FiSmile,
  FiBell,
} from "react-icons/fi";
import "./App.css";

const SOCKET_SERVER_URL = "http://localhost:4000";

// emoji list
const EMOJIS = [
  "😀",
  "😁",
  "😂",
  "🤣",
  "😊",
  "😍",
  "😎",
  "🤔",
  "😢",
  "🙏",
  "👍",
  "🔥",
  "🎉",
  "❤️",
];

// single socket instance
const socket = io(SOCKET_SERVER_URL, { autoConnect: false });

// helper to format ISO time from backend
function formatTime(iso) {
  const date = new Date(iso);
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function App() {
  const [username, setUsername] = useState("");
  const [room, setRoom] = useState("general");
  const [isJoined, setIsJoined] = useState(false);

  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState([]);

  const [onlineUsers, setOnlineUsers] = useState([]); // array of names
  const [typingUsers, setTypingUsers] = useState([]);

  const [isEditingName, setIsEditingName] = useState(false);
  const [newName, setNewName] = useState("");

  const [theme, setTheme] = useState("dark");
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);

  const [notificationsAllowed, setNotificationsAllowed] = useState(() => {
    if (typeof Notification === "undefined") return false;
    return Notification.permission === "granted";
  });

  const typingTimeoutRef = useRef(null);
  const messagesEndRef = useRef(null);
  const usernameRef = useRef("");
  const [clientId] = useState(() => Math.random().toString(36).slice(2)); // for message IDs

  // keep ref updated
  useEffect(() => {
    usernameRef.current = username;
  }, [username]);

  // auto-scroll
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // socket listeners
  useEffect(() => {
    // debug connection logs
    socket.on("connect", () => {
      console.log("✅ Connected to socket.io server, id:", socket.id);
    });

    socket.on("connect_error", (err) => {
      console.error("❌ Socket connect_error:", err.message);
    });

    socket.on("disconnect", (reason) => {
      console.log("⚠️ Socket disconnected:", reason);
    });

    // history
    socket.on("history", (history) => {
      setMessages(history);
    });

    // new message
    socket.on("message", (msg) => {
      setMessages((prev) => [...prev, msg]);

      const isSystem = msg.sender === "System";
      const isSelf = msg.sender === usernameRef.current;

      // mark as seen by non-sender
      if (!isSystem && !isSelf) {
        socket.emit("messageSeen", msg.id);
      }

      // browser notifications
      if (
        notificationsAllowed &&
        typeof Notification !== "undefined" &&
        Notification.permission === "granted" &&
        !isSystem &&
        !isSelf &&
        document.visibilityState === "hidden"
      ) {
        new Notification(`New message from ${msg.sender}`, {
          body: msg.text || "New message",
          tag: msg.id,
        });
      }
    });

    // user list
    socket.on("userList", (users) => {
      setOnlineUsers(users);
    });

    // typing indicator
    socket.on("userTyping", ({ username, isTyping }) => {
      setTypingUsers((prev) => {
        if (isTyping) {
          if (!prev.includes(username)) return [...prev, username];
          return prev;
        } else {
          return prev.filter((name) => name !== username);
        }
      });
    });

    // message status updates (seen) for ticks
    socket.on("messageStatusUpdate", ({ id, status }) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === id ? { ...m, status } : m))
      );
    });

    // full seen-by list updates
    socket.on("messageSeenUpdate", ({ id, seenBy }) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === id ? { ...m, seenBy } : m))
      );
    });

    return () => {
      socket.off("connect");
      socket.off("connect_error");
      socket.off("disconnect");
      socket.off("history");
      socket.off("message");
      socket.off("userList");
      socket.off("userTyping");
      socket.off("messageStatusUpdate");
      socket.off("messageSeenUpdate");
    };
  }, [notificationsAllowed]);

  // join chat
  const handleJoin = (e) => {
    e.preventDefault();
    const trimmed = username.trim();
    if (!trimmed) return;

    setUsername(trimmed);
    setNewName(trimmed);

    socket.connect();
    socket.emit("join", { username: trimmed, room });

    setIsJoined(true);
  };

  // send message
  const handleSendMessage = (e) => {
    e.preventDefault();
    const trimmed = message.trim();
    if (!trimmed) return;

    const id = `${clientId}-${Date.now()}`;
    socket.emit("chatMessage", { id, text: trimmed });

    setMessage("");
    setShowEmojiPicker(false);
    socket.emit("typing", false);
  };

  // typing handler
  const handleTyping = (e) => {
    const value = e.target.value;
    setMessage(value);

    socket.emit("typing", true);

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }
    typingTimeoutRef.current = setTimeout(() => {
      socket.emit("typing", false);
    }, 1000);
  };

  // save new display name
  const handleSaveName = (e) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;

    socket.emit("changeName", trimmed);
    setUsername(trimmed);
    setIsEditingName(false);
  };

  // emoji click
  const handleEmojiClick = (emoji) => {
    setMessage((prev) => prev + emoji);
    setShowEmojiPicker(false);
  };

  // theme toggle
  const toggleTheme = () => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  };

  // enable notifications
  const handleEnableNotifications = async () => {
    if (typeof Notification === "undefined") {
      alert("This browser does not support notifications.");
      return;
    }

    if (Notification.permission === "granted") {
      setNotificationsAllowed(true);
      return;
    }

    const permission = await Notification.requestPermission();
    setNotificationsAllowed(permission === "granted");
  };

  /* ---------------- JOIN SCREEN ---------------- */

  if (!isJoined) {
    return (
      <div className={`app-root theme-${theme}`}>
        <div className="join-card">
          <div className="join-header-row">
            <div className="join-logo">
              <FiMessageCircle size={26} />
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={toggleTheme}
              title="Toggle theme"
            >
              {theme === "dark" ? <FiSun /> : <FiMoon />}
            </button>
          </div>

          <h1 className="join-title">Team Chat</h1>
          <p className="join-subtitle">
            Real-time group chat with rooms, typing indicators & emoji.
          </p>

          <form onSubmit={handleJoin} className="join-form">
            <label className="field-label">Display name</label>
            <input
              type="text"
              className="text-input"
              placeholder="e.g. Harshini"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />

            <label className="field-label">Choose room</label>
            <select
              className="text-input"
              value={room}
              onChange={(e) => setRoom(e.target.value)}
            >
              <option value="general">General</option>
              <option value="project">Project</option>
              <option value="random">Random</option>
            </select>

            <button type="submit" className="primary-btn">
              Join Chat
            </button>
          </form>

          <p className="join-footnote">
            Your name & room are visible to everyone in that room.
          </p>
        </div>
      </div>
    );
  }

  /* ---------------- CHAT SCREEN ---------------- */

  return (
    <div className={`app-root theme-${theme}`}>
      <div className="chat-shell">
        {/* Sidebar */}
        <aside className="sidebar">
          <header className="sidebar-header">
            <div className="sidebar-title">
              <FiUsers />
              <span>Online</span>
            </div>
            <span className="badge">{onlineUsers.length}</span>
          </header>

          <p className="sidebar-you">
            You are <span className="pill">{username}</span> in{" "}
            <span className="pill">#{room}</span>
          </p>

          <div className="sidebar-users">
            {onlineUsers.length === 0 && (
              <p className="sidebar-empty">No users online.</p>
            )}

            {onlineUsers.map((name, i) => {
              const isYou = name === username;
              return (
                <div
                  key={i}
                  className={`user-item ${isYou ? "user-item--self" : ""}`}
                >
                  <div className="avatar">
                    {name.charAt(0).toUpperCase()}
                  </div>
                  <div className="user-meta">
                    <span className="user-name">
                      {name}
                      {isYou && <span className="tag-you">you</span>}
                    </span>
                    <span className="user-status">
                      <span className="status-dot" /> online
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* Main chat */}
        <main className="chat-main">
          {/* Header */}
          <header className="chat-header">
            <div>
              <h2>#{room} room</h2>
              <p>
                Connected as{" "}
                {!isEditingName ? (
                  <>
                    <strong>{username}</strong>{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setNewName(username);
                        setIsEditingName(true);
                      }}
                      className="edit-name-btn"
                    >
                      edit
                    </button>
                  </>
                ) : (
                  <form
                    onSubmit={handleSaveName}
                    className="edit-name-form"
                  >
                    <input
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                    />
                    <button type="submit">save</button>
                  </form>
                )}
              </p>
            </div>
            <div className="chat-header-right">
              <button
                type="button"
                className="icon-btn"
                onClick={handleEnableNotifications}
                title={
                  notificationsAllowed
                    ? "Notifications enabled"
                    : "Enable notifications"
                }
              >
                <FiBell />
              </button>

              <button
                type="button"
                className="icon-btn"
                onClick={toggleTheme}
                title="Toggle theme"
              >
                {theme === "dark" ? <FiSun /> : <FiMoon />}
              </button>

              <span className="header-pill">
                {onlineUsers.length} online
              </span>
            </div>
          </header>

          {/* Messages */}
          <section className="messages-panel">
            {messages.map((msg, index) => {
              const isSelf = msg.sender === usernameRef.current;
              const isSystem = msg.sender === "System";

              const rowClass = isSystem
                ? "message-row message-row--system"
                : isSelf
                ? "message-row me"
                : "message-row them";

              const bubbleClass = isSystem
                ? "message-bubble message-bubble--system"
                : isSelf
                ? "message-bubble message-bubble--me"
                : "message-bubble message-bubble--them";

              const status = isSelf ? msg.status || "delivered" : null;

              return (
                <div key={index} className={rowClass}>
                  {!isSelf && !isSystem && (
                    <div className="message-avatar">
                      {msg.sender.charAt(0).toUpperCase()}
                    </div>
                  )}

                  <div className={bubbleClass}>
                    {!isSystem && (
                      <div className="message-meta">
                        <span className="message-sender">
                          {isSelf ? "You" : msg.sender}
                        </span>
                        <span className="message-time">
                          {formatTime(msg.time)}
                        </span>
                      </div>
                    )}

                    <div className="message-text">
                      {msg.text}
                      {isSelf && status && (
                        <span
                          className={`msg-status msg-status--${status}`}
                        >
                          {status === "seen" ? "✓✓" : "✓✓"}
                        </span>
                      )}
                    </div>

                    {isSystem && (
                      <div className="message-time system-time">
                        {formatTime(msg.time)}
                      </div>
                    )}

                    {/* Seen by list for your own messages */}
                    {isSelf &&
                      msg.seenBy &&
                      Array.isArray(msg.seenBy) &&
                      msg.seenBy.length > 0 && (
                        <div className="message-time">
                          Seen by: {msg.seenBy.join(", ")}
                        </div>
                      )}
                  </div>
                </div>
              );
            })}
            <div ref={messagesEndRef} />
          </section>

          {/* Typing indicator */}
          <div className="typing-bar">
            {typingUsers.length > 0 && (
              <span>
                {typingUsers.join(", ")}{" "}
                {typingUsers.length === 1 ? "is" : "are"} typing…
              </span>
            )}
          </div>

          {/* Input */}
          <form className="input-bar" onSubmit={handleSendMessage}>
            <div className="emoji-wrapper">
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowEmojiPicker((s) => !s)}
                title="Emoji"
              >
                <FiSmile />
              </button>
              {showEmojiPicker && (
                <div className="emoji-picker">
                  {EMOJIS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => handleEmojiClick(emoji)}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <input
              type="text"
              className="input-field"
              placeholder="Type a message..."
              value={message}
              onChange={handleTyping}
            />
            <button type="submit" className="send-btn">
              <FiSend size={18} />
              <span>Send</span>
            </button>
          </form>
        </main>
      </div>
    </div>
  );
}

export default App;
