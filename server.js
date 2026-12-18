
require("dotenv").config();

const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const session = require("express-session");
const PgSession = require("connect-pg-simple")(session);
const { Pool } = require("pg");
const bcrypt = require("bcryptjs");
const path = require("path");

const app = express();

const PORT = process.env.PORT || 3000;

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be configured.");
}

if (
  process.env.NODE_ENV === "production" &&
  (!process.env.SESSION_SECRET ||
    process.env.SESSION_SECRET === "replace-this-before-deployment")
) {
  throw new Error("A secure SESSION_SECRET must be configured.");
}

// Connect to Neon PostgreSQL.
const pool = new Pool({
  connectionString: process.env.DATABASE_URL
});

pool.on("error", (error) => {
  console.error("Unexpected database pool error:", error);
});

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

// Store admin sessions in PostgreSQL.
app.use(session({
  store: new PgSession({
    pool,
    tableName: "user_sessions",
    createTableIfMissing: true
  }),
  name: "connect.sid",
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
app.get("/api/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");

    res.json({
      status: "ok",
      database: "connected"
    });
  } catch (error) {
    console.error("Health check error:", error);

    res.status(503).json({
      status: "error",
      database: "unavailable"
    });
  }
});

// Submit a consultation request
app.post("/api/bookings", async (req, res) => {
  try {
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
      typeof name !== "string" ||
      typeof email !== "string" ||
      typeof country !== "string" ||
      typeof service !== "string" ||
      typeof preferred_date !== "string" ||
      typeof preferred_time !== "string" ||
      typeof message !== "undefined" && typeof message !== "string"
    ) {
      return res.status(400).json({
        error: "Please check the information entered."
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

    const result = await pool.query(
      `INSERT INTO bookings (
        name,
        email,
        country,
        service,
        preferred_date,
        preferred_time,
        message
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING id`,
      [
        name.trim().slice(0, 120),
        email.trim().slice(0, 200),
        country.trim().slice(0, 80),
        service,
        preferred_date,
        preferred_time.trim().slice(0, 40),
        (message || "").trim().slice(0, 1500)
      ]
    );

    res.status(201).json({
      message: "Your request has been received. It is pending confirmation.",
      id: result.rows[0].id
    });

  } catch (error) {
    console.error("Booking submission error:", error);

    res.status(500).json({
      error: "We could not submit your request. Please try again."
    });
  }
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

    console.log("Admin diagnostic:", {
  submittedPasswordLength: password.length,
  storedHashLength: process.env.ADMIN_PASSWORD_HASH.length,
  storedHashPrefix: process.env.ADMIN_PASSWORD_HASH.substring(0, 7)
});
    
    const validPassword = await bcrypt.compare(
      password,
      process.env.ADMIN_PASSWORD_HASH
    );

    if (!validUser) {
  console.log("Admin login diagnostic: username mismatch");
  return res.status(401).json({
    error: "Incorrect login details."
  });
}

if (!validPassword) {
  console.log("Admin login diagnostic: password mismatch");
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

        res.json({
          message: "Signed in successfully."
        });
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

    res.json({
      message: "Signed out successfully."
    });
  });
});

// Retrieve all bookings
app.get("/api/admin/bookings", requireAdmin, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT *
      FROM bookings
      ORDER BY created_at DESC
    `);

    res.json(result.rows);

  } catch (error) {
    console.error("Retrieve bookings error:", error);

    res.status(500).json({
      error: "Unable to retrieve bookings."
    });
  }
});

// Update booking status
app.patch("/api/admin/bookings/:id", requireAdmin, async (req, res) => {
  try {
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

    const result = await pool.query(
      `UPDATE bookings
       SET status = $1
       WHERE id = $2
       RETURNING id`,
      [status, bookingId]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        error: "Booking not found."
      });
    }

    res.json({
      message: "Booking status updated successfully."
    });

  } catch (error) {
    console.error("Update booking error:", error);

    res.status(500).json({
      error: "Unable to update booking status."
    });
  }
});

// Create the bookings table before starting the server.
async function startServer() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS bookings (
        id BIGSERIAL PRIMARY KEY,
        name VARCHAR(120) NOT NULL,
        email VARCHAR(200) NOT NULL,
        country VARCHAR(80) NOT NULL,
        service TEXT NOT NULL,
        preferred_date DATE NOT NULL,
        preferred_time VARCHAR(40) NOT NULL,
        message TEXT DEFAULT '',
        status VARCHAR(20) NOT NULL DEFAULT 'Pending',
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);

    app.listen(PORT, () => {
      console.log(
        `Vivienne Essien website running on port ${PORT}`
      );
    });

  } catch (error) {
    console.error("Unable to start the application:", error);
    process.exit(1);
  }
}

startServer();
