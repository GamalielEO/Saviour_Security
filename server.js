const express = require("express");
const axios = require("axios");
const http = require("http");
const socketIo = require("socket.io");
const cors = require("cors");

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

const port = process.env.PORT || 3000;
const API_TOKEN = "1H-jf683FcBC0aoC70BteM_sVKIKSiVL";
const BASE_URL = "https://ny3.blynk.cloud/external/api";

// Middleware
app.use(cors());
app.set("view engine", "ejs");
app.use(express.static("public"));
app.use(express.json());

// Cache setup
const cache = {
  data: null,
  lastUpdated: 0,
  ttl: 5000
};

// Improved Blynk data fetcher
async function fetchBlynkData() {
  const endpoints = {
    isConnected: `${BASE_URL}/isHardwareConnected?token=${API_TOKEN}`,
    visitorPassword: `${BASE_URL}/get?token=${API_TOKEN}&V0`,
    unknownUser: `${BASE_URL}/get?token=${API_TOKEN}&V1`,
    securityBreach: `${BASE_URL}/get?token=${API_TOKEN}&V2`,
    doorStatus: `${BASE_URL}/get?token=${API_TOKEN}&V3`,
    securityMode: `${BASE_URL}/get?token=${API_TOKEN}&V4`,
  };

  try {
    const responses = await Promise.all(
      Object.entries(endpoints).map(async ([key, url]) => {
        try {
          const response = await axios.get(url, { timeout: 3000 });
          return { key, data: response.data };
        } catch (err) {
          console.error(`Error fetching ${key}:`, err.message);
          return { key, data: "N/A" };
        }
      })
    );

    return responses.reduce((acc, { key, data }) => ({ ...acc, [key]: data }), {});
  } catch (error) {
    console.error("Blynk connection error:", error);
    throw error;
  }
}

// Data management
async function getSystemData() {
  const now = Date.now();
  if (!cache.data || now - cache.lastUpdated > cache.ttl) {
    try {
      cache.data = await fetchBlynkData();
      cache.lastUpdated = now;
      io.emit("systemUpdate", cache.data); // Send to all clients
    } catch (error) {
      console.log("Using cached data due to error");
    }
  }
  return cache.data || {};
}

// Routes
app.get("/", async (req, res) => {
  try {
    const data = await getSystemData();
    res.render("dashboard", data);
  } catch (error) {
    res.status(500).render("error", { message: "System unavailable" });
  }
});

app.get("/data", async (req, res) => {
  try {
    const data = await getSystemData();
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: "Unable to fetch system data" });
  }
});

app.post("/updateDoor", async (req, res) => {
  try {
    const { value } = req.body;
    await axios.get(`${BASE_URL}/update?token=${API_TOKEN}&V3=${value}`);
    cache.lastUpdated = 0;
    io.emit("systemUpdate", await getSystemData());
    res.json({ success: true });
  } catch (error) {
    console.error("Door update failed:", error);
    res.status(500).json({ error: "Update failed" });
  }
});

app.post("/updateSecurity", async (req, res) => {
  try {
    const { value } = req.body;
    await axios.get(`${BASE_URL}/update?token=${API_TOKEN}&V4=${value}`);
    cache.lastUpdated = 0;
    io.emit("systemUpdate", await getSystemData());
    res.json({ success: true });
  } catch (error) {
    console.error("Security update failed:", error);
    res.status(500).json({ error: "Update failed" });
  }
});

// WebSocket setup
io.on("connection", (socket) => {
  console.log("Client connected:", socket.id);
  
  socket.on("disconnect", () => {
    console.log("Client disconnected:", socket.id);
  });
});

// Background updates
setInterval(async () => {
  try {
    await getSystemData();
  } catch (error) {
    console.error("Background update error:", error);
  }
}, cache.ttl);

server.listen(port, () => {
  console.log(`Server running at http://localhost:${port}`);
});