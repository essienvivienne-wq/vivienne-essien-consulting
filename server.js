// Rename this file to server.js before running.
require("dotenv").config();
const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const session = require("express-session");
const SQLiteStore = require("connect-sqlite3")(session);
const bcrypt = require("bcryptjs");
const Database = require("better-sqlite3");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const DB_PATH = process.env.DB_PATH || "./data/bookings.db";
const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");

db.exec(`
  CREATE TABLE IF NOT EXISTS bookings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    country TEXT NOT NULL,
    service TEXT NOT NULL,
    preferred_date TEXT NOT NULL,
    preferred_time TEXT NOT NULL,
    message TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Pending',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.urlencoded({ extended: false, limit: "20kb" }));
app.use(express.json({ limit: "20kb" }));
app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 100 }));
app.use(session({
  store: new SQLiteStore({ db: "sessions.sqlite", dir: "./data" }),
  secret: process.env.SESSION_SECRET || "replace-this-before-deployment",
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 1000 * 60 * 60 * 8
  }
}));

app.use(express.static(path.join(__dirname, "public")));

const services = [
  "Bookkeeping & accounting support",
  "Financial reporting & analysis",
  "Internal controls review",
  "Internal audit support",
  "Finance process improvement",
  "Business finance health check"
];

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}
function requireAdmin(req, res, next) {
  if (req.session && req.session.admin) return next();
  return res.redirect("/admin.html");
}

app.post("/api/bookings", (req, res) => {
  const { name, email, country, service, preferred_date, preferred_time, message } = req.body;
  if (!name || !email || !country || !service || !preferred_date || !preferred_time) {
    return res.status(400).json({ error: "Please complete all required fields." });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !services.includes(service)) {
    return res.status(400).json({ error: "Please check your email address and selected service." });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(preferred_date) || preferred_date < new Date().toISOString().slice(0,10)) {
    return res.status(400).json({ error: "Please choose a valid future date." });
  }
  const result = db.prepare(`
    INSERT INTO bookings (name,email,country,service,preferred_date,preferred_time,message)
    VALUES (?,?,?,?,?,?,?)
  `).run(
    String(name).trim().slice(0,120), String(email).trim().slice(0,200),
    String(country).slice(0,80), service, preferred_date,
    String(preferred_time).slice(0,40), String(message || "").trim().slice(0,1500)
  );
  res.status(201).json({ message: "Your request has been received. It is pending confirmation.", id: result.lastInsertRowid });
});

app.post("/api/admin/login", rateLimit({ windowMs: 15 * 60 * 1000, limit: 10 }), async (req, res) => {
  const { username, password } = req.body;
  if (!process.env.ADMIN_USERNAME || !process.env.ADMIN_PASSWORD_HASH) {
    return res.status(503).json({ error: "Admin login is not configured. Follow the setup guide." });
  }
  const validUser = username === process.env.ADMIN_USERNAME;
  const validPass = await bcrypt.compare(password || "", process.env.ADMIN_PASSWORD_HASH);
  if (!validUser || !validPass) return res.status(401).json({ error: "Incorrect login details." });
  req.session.admin = true;
  res.json({ message: "Signed in." });
});

app.post("/api/admin/logout", requireAdmin, (req, res) => {
  req.session.destroy(() => res.json({ message: "Signed out." }));
});

app.get("/api/admin/bookings", requireAdmin, (req, res) => {
  const rows = db.prepare("SELECT * FROM bookings ORDER BY created_at DESC").all();
  res.json(rows);
});

app.patch("/api/admin/bookings/:id", requireAdmin, (req, res) => {
  const allowed = ["Pending", "Confirmed", "Declined"];
  const status = req.body.status;
  if (!allowed.includes(status)) return res.status(400).json({ error: "Invalid status." });
  const result = db.prepare("UPDATE bookings SET status=? WHERE id=?").run(status, Number(req.params.id));
  if (!result.changes) return res.status(404).json({ error: "Booking not found." });
  res.json({ message: "Booking updated." });
});

app.get("/api/health", (req, res) => res.json({ status: "ok" }));

app.listen(PORT, () => console.log(`Vivienne Essien website running on port ${PORT}`));
