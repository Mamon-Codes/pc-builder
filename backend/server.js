const mysql = require('mysql2');
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const { GoogleGenerativeAI } = require("@google/generative-ai");
require("dotenv").config();

const app = express();
app.use(cors());
app.use(express.json());

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// Directory for images
const IMAGE_DIR = path.join(__dirname, 'public/images');
const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'];

// Serve images by product ID
app.get('/images/by-id/:productid', (req, res) => {
  const dir = path.join(__dirname, 'public/images');
  const { productid } = req.params;

  // Read all files in the directory
  const files = fs.readdirSync(dir);

  // Find file where the name matches productid (case-insensitive)
  const file = files.find(f => path.parse(f).name.toLowerCase() === productid.toLowerCase());

  if (file) {
    const filepath = path.join(dir, file);
    return res.sendFile(filepath);
  }

  console.log('Image not found for ID:', productid);
  res.status(404).send('Image not found');
});

// Serve all images statically
app.use('/images', express.static(IMAGE_DIR));

// MySQL connection
const db = mysql.createConnection({
  host: 'localhost',
  user: 'root',
  password: 'iammhe',
  database: 'pcbuilder'
});

db.connect(err => {
  if (err) {
    console.log("Error connecting to database:", err);
    return;
  }
  console.log("Database connected");
});

// Component tables
const tables = {
  cpu: "cpulist",
  mobo: "mobolist",
  ram: "ramlist",
  ssd: "ssdlist",
  gpu: "gpulist",
  psu: "psulist",
  case: "caselist"
};

app.get('/api/:component', (req, res) => {
  const component = req.params.component;
  if (!tables[component]) {
    return res.status(400).json({ error: "Invalid component type" });
  }

  const table = tables[component];
  db.query(`SELECT * FROM ${table}`, (err, results) => {
    if (err) return res.status(500).json({ error: err.message });

    const updatedResults = results.map(item => ({
      ...item,
      image: `http://localhost:3000/images/by-id/${item.id}`
    }));

    res.json(updatedResults);
  });
});

app.post("/home/search", (req, res) => {
  const search = req.body.search;

  const queries = Object.values(tables).map(table => {
    return new Promise((resolve, reject) => {
      db.query(`SELECT * FROM ${table} WHERE name LIKE ?`, [`%${search}%`], (err, results) => {
        if (err) return reject(err);

        const updatedResults = results.map(item => ({
          ...item,
          image: `http://localhost:3000/images/by-id/${item.id}`
        }));

        resolve(updatedResults);
      });
    });
  });

  Promise.all(queries)
    .then(resultsArray => res.json(resultsArray.flat()))
    .catch(err => {
      console.log(err);
      res.status(500).json({ error: "Database query failed" });
    });
});


// 🧠 Gemini Chat Endpoint (replacing old /chat)
app.post("/chat", async (req, res) => {
  const { message } = req.body;
  console.log(message);

  try {
    // Get the Gemini model
    const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });

    // Structured prompt for PC build
    const structuredPrompt = `Based on this request: "${message}"

Provide a PC build in this exact format (use realistic current prices in bangladeshi currency, don't cross the budget. don't put comma (,) inside amount or price):
provide response in the given format. no extra text is required.

CPU: "[model]", Price: "[price] taka"
GPU: "[model]", Price: "[price] taka"
Motherboard: "[model]", Price: "[price] taka"
RAM: "[model]", Price: "[price] taka"
Storage: "[model]", Price: "[price] taka"
PSU: "[model]", Price: "[price] taka"
Case: "[model]", Price: "[price] taka"

Total: "[total] taka"
`;

    // Generate content from Gemini
    const result = await model.generateContent(structuredPrompt);
    const response = await result.response;
    const reply = response.text();

    res.json({ reply });
    console.log(reply);
  } catch (err) {
    console.error(err.message || err);
    res.status(500).json({ error: err.message || "Error fetching from Gemini API" });
  }
});

// Start server
app.listen(3000, () => {
  console.log("Server running on http://localhost:3000");
});
