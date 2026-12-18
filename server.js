
require("dotenv").config();

const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const session = require("express-session");
const SQLiteStore = require("connect-sqlite3")(session);
const bcrypt = require("bcryptjs");
const Database = require("better-sqlite3");
const path = require("path");
const fs = require("fs");

const app = express();

const PORT = process.env.PORT || 3000;
const DATA_DIR = path.resolve(process.env.DATA_DIR || "./data");
const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, "bookings.db");

// Create the database directory automatically.
fs.mkdirSync(DATA_DIR, { recursive: true });

// Require a proper session secret in production.
if (
  process.env.NODE_ENV === "production" &&
  (!process.env.SESSION_SECRET ||
   process.env.SESSION_SECRET === "replace-this-before-deployment")
) {
  throw new Error("A secure SESSION_SECRET must be configured.");
}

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

app.use(express.urlencoded({
  extended: false,
  limit: "20kb"
}));

app.use(express.json({ limit: "20kb" }));

app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100
}));

app.use(session({
  store: new SQLiteStore({
    db: "sessions.sqlite",
    dir: DATA_DIR
  }),
  secret: process.env.SESSION_SECRET || "development-only-secret-change-me",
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

function requireAdmin(req, res, next) {
  if (req.session && req.session.admin) {
    return next();
  }

  return res.status(401).json({
    error: "Please sign in to access this area."
  });
}

// Health check
app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

// Submit a consultation request
app.post("/api/bookings", (req, res) => {
  const {
    name,
    email,
    country,
    service,
    preferred_date,
    preferred_time,
    message
  } = req.body;

  if (
    !name ||
    !email ||
    !country ||
    !service ||
    !preferred_date ||
    !preferred_time
  ) {
    return res.status(400).json({
      error: "Please complete all required fields."
    });
  }

  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !services.includes(service)
  ) {
    return res.status(400).json({
      error: "Please check your email address and selected service."
    });
  }

  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(preferred_date);

  if (!dateMatch) {
    return res.status(400).json({
      error: "Please select a valid date."
    });
  }

  const requestedDate = new Date(
    Number(dateMatch[1]),
    Number(dateMatch[2]) - 1,
    Number(dateMatch[3])
  );

  if (
    requestedDate.getFullYear() !== Number(dateMatch[1]) ||
    requestedDate.getMonth() !== Number(dateMatch[2]) - 1 ||
    requestedDate.getDate() !== Number(dateMatch[3])
  ) {
    return res.status(400).json({
      error: "Please select a valid date."
    });
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (requestedDate < today) {
    return res.status(400).json({
      error: "Please choose a future date."
    });
  }

  const result = db.prepare(`
    INSERT INTO bookings (
      name,
      email,
      country,
      service,
      preferred_date,
      preferred_time,
      message
    )
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    String(name).trim().slice(0, 120),
    String(email).trim().slice(0, 200),
    String(country).slice(0, 80),
    service,
    preferred_date,
    String(preferred_time).slice(0, 40),
    String(message || "").trim().slice(0, 1500)
  );

  res.status(201).json({
    message: "Your request has been received. It is pending confirmation.",
    id: result.lastInsertRowid
  });
});

// Admin login
const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: {
    error: "Too many login attempts. Please try again later."
  }
});

app.post("/api/admin/login", adminLoginLimiter, async (req, res) => {
  const { username, password } = req.body;

  if (
    !process.env.ADMIN_USERNAME ||
    !process.env.ADMIN_PASSWORD_HASH
  ) {
    return res.status(503).json({
      error: "Admin login has not been configured."
    });
  }

  if (
    typeof username !== "string" ||
    typeof password !== "string"
  ) {
    return res.status(400).json({
      error: "Please enter your username and password."
    });
  }

  try {
    const validUser = username === process.env.ADMIN_USERNAME;

    const validPassword = await bcrypt.compare(
      password,
      process.env.ADMIN_PASSWORD_HASH
    );

    if (!validUser || !validPassword) {
      return res.status(401).json({
        error: "Incorrect login details."
      });
    }

    req.session.regenerate((error) => {
      if (error) {
        return res.status(500).json({
          error: "Unable to create a secure session."
        });
      }

      req.session.admin = true;

      req.session.save((saveError) => {
        if (saveError) {
          return res.status(500).json({
            error: "Unable to save your login session."
          });
        }

        res.json({ message: "Signed in successfully." });
      });
    });

  } catch (error) {
    console.error("Admin login error:", error);

    res.status(500).json({
      error: "An error occurred during login."
    });
  }
});

// Admin logout
app.post("/api/admin/logout", requireAdmin, (req, res) => {
  req.session.destroy((error) => {
    if (error) {
      return res.status(500).json({
        error: "Unable to sign out."
      });
    }

    res.clearCookie("connect.sid");

    res.json({ message: "Signed out successfully." });
  });
});

// Retrieve all bookings
app.get("/api/admin/bookings", requireAdmin, (req, res) => {
  const bookings = db.prepare(`
    SELECT *
    FROM bookings
    ORDER BY created_at DESC
  `).all();

  res.json(bookings);
});

// Update booking status
app.patch("/api/admin/bookings/:id", requireAdmin, (req, res) => {
  const allowedStatuses = [
    "Pending",
    "Confirmed",
    "Declined"
  ];

  const status = req.body.status;
  const bookingId = Number(req.params.id);

  if (!Number.isInteger(bookingId) || bookingId <= 0) {
    return res.status(400).json({
      error: "Invalid booking reference."
    });
  }

  if (!allowedStatuses.includes(status)) {
    return res.status(400).json({
      error: "Invalid booking status."
    });
  }

  const result = db.prepare(`
    UPDATE bookings
    SET status = ?
    WHERE id = ?
  `).run(status, bookingId);

  if (!result.changes) {
    return res.status(404).json({
      error: "Booking not found."
    });
  }

  res.json({
    message: "Booking status updated successfully."
  });
});

// Start server
app.listen(PORT, () => {
  console.log(
    `Vivienne Essien website running on port ${PORT}`
  );
});
