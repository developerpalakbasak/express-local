import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import os from 'os';
import http from 'http';
import cors from 'cors';
import morgan from 'morgan';
import QRCode from 'qrcode';

const app = express();
const port = 4000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Base uploads directory
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

// Supported folders
const folders = ['audio', 'video', 'pictures', 'documents', 'files'];
folders.forEach(f => {
  const folderPath = path.join(uploadsDir, f);
  if (!fs.existsSync(folderPath)) fs.mkdirSync(folderPath, { recursive: true });
});

// Middleware
app.use(cors());
app.use(morgan('dev'));
app.use(express.static(path.join(__dirname, 'public')));

// Helper functions
function getNetworkIP() {
  const interfaces = os.networkInterfaces();
  for (const name in interfaces) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) return iface.address;
    }
  }
  return null;
}

function formatSize(bytes) {
  if (!bytes) return '0 Bytes';
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return (bytes / Math.pow(1024, i)).toFixed(2) + ' ' + sizes[i];
}

function getFileType(filename) {
  const ext = path.extname(filename).toLowerCase();
  const videoExts = ['.mp4', '.mkv', '.3gp', '.avi', '.mov'];
  const audioExts = ['.mp3', '.wav', '.m4a', '.flac'];
  const pictureExts = ['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp'];
  const docExts = ['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.txt'];

  if (videoExts.includes(ext)) return 'video';
  if (audioExts.includes(ext)) return 'audio';
  if (pictureExts.includes(ext)) return 'pictures';
  if (docExts.includes(ext)) return 'documents';
  return 'files';
}

// ------------------------
// STREAMING UPLOAD
// ------------------------

app.post('/upload', (req, res) => {
  const filename = req.query.filename;
  if (!filename) return res.status(400).send("Filename required");

  const type = getFileType(filename); // determine folder
  const folderPath = path.join(uploadsDir, type);

  // Decode URL-encoded filename
  const decoded = decodeURIComponent(filename);

  // Get only the base filename (ignore folder structure)
  let baseName = path.basename(decoded);

  let name = path.parse(baseName).name;
  let ext = path.parse(baseName).ext;

  // Check if file exists and add _1, _2, etc.
  let filePath = path.join(folderPath, baseName);
  let counter = 1;
  while (fs.existsSync(filePath)) {
    filePath = path.join(folderPath, `${name}_${counter}${ext}`);
    counter++;
  }

  const writeStream = fs.createWriteStream(filePath, { highWaterMark: 1024 * 1024 });
  req.pipe(writeStream);

  req.on('aborted', () => {
    writeStream.destroy();
    fs.unlink(filePath, () => { });
    console.log("Upload aborted:", path.basename(filePath));
  });

  writeStream.on('finish', () => {
    console.log("Upload completed:", path.basename(filePath));
    res.status(200).json({ success: true, folder: type, filename: path.basename(filePath) });
  });

  writeStream.on('error', (err) => {
    console.error("Write error:", err);
    res.status(500).send("Upload failed");
  });
});



// ------------------------
// STREAMING DOWNLOAD
// ------------------------
app.get('/download/:type/:filename', (req, res) => {
  const { type, filename } = req.params;
  if (!folders.includes(type)) return res.status(400).send("Invalid folder type");

  const filePath = path.join(uploadsDir, type, filename);
  if (!fs.existsSync(filePath)) return res.status(404).send("File not found");

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;

  if (range) {
    const parts = range.replace(/bytes=/, "").split("-");
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;

    if (start >= fileSize || end >= fileSize) {
      res.status(416).setHeader('Content-Range', `bytes */${fileSize}`);
      return res.end();
    }

    const chunkSize = (end - start) + 1;
    const readStream = fs.createReadStream(filePath, { start, end, highWaterMark: 1024 * 1024 });

    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': 'application/octet-stream'
    });

    readStream.pipe(res);
  } else {
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': 'application/octet-stream',
      'Accept-Ranges': 'bytes'
    });
    fs.createReadStream(filePath, { highWaterMark: 1024 * 1024 }).pipe(res);
  }
});

// ------------------------
// FILE LIST API
// ------------------------
app.get('/api/files', (req, res) => {
  try {
    const allFiles = [];
    folders.forEach(type => {
      const folderPath = path.join(uploadsDir, type);
      const files = fs.readdirSync(folderPath).map(f => {
        const stats = fs.statSync(path.join(folderPath, f));
        return {
          name: f,
          size: formatSize(stats.size),
          date: stats.mtime.toLocaleString(),
          type
        };
      });
      allFiles.push(...files);
    });
    res.json(allFiles);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to read files' });
  }
});

// ------------------------
// SERVER
// ------------------------
const server = http.createServer(app);
server.timeout = 60 * 60 * 1000; // 1 hour

server.listen(port, '0.0.0.0', async () => {
  const ip = getNetworkIP();
  console.log("🚀 Server running:");
  console.log(`Local: http://localhost:${port}`);
  if (ip) {
    const url = `http://${ip}:${port}`;
    console.log(`Network: ${url}`);
    const qr = await QRCode.toString(url, { type: 'terminal', small: true });
    console.log(qr);
  }
});