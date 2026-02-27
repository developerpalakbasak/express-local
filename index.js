import express from 'express';
import multer from 'multer';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { fileURLToPath } from 'url';
import morgan from 'morgan';
import http from 'http';
import os from 'os';
import cors from 'cors';
import fs from 'fs';
import QRCode from 'qrcode';

const app = express();
const port = 4000;

// Enhanced CORS configuration
const corsOptions = {
  origin: '*',
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type'],
  maxAge: 86400
};

// Apply CORS globally with the above options
app.use(cors(corsOptions));

// Morgan logger
morgan.token('time', () => {
  const now = new Date();
  return now.toTimeString().split(' ')[0]; // HH:MM:SS
});
app.use(morgan('[:time] :method :url :status :res[content-length] - :response-time ms'));

// Setup __dirname
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure uploads directory exists
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Multer setup with timestamp in filename
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const extension = path.extname(file.originalname);
    const originalBasename = path.basename(file.originalname, extension);
    
    const truncatedName = originalBasename.length > 30 
      ? originalBasename.substring(0, 30)
      : originalBasename;
    
    const filename = `${truncatedName}_${Date.now()}${extension}`;
    cb(null, filename);
  }
});

const upload = multer({ storage });

// Get IP address
function getNetworkIP() {
  const interfaces = os.networkInterfaces();
  
  for (const interfaceName in interfaces) {
    for (const iface of interfaces[interfaceName]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return null;
}

// Route to serve HTML directly
app.get('/', cors(corsOptions), (req, res) => {
  // Get network IP and URLs
  const networkIP = getNetworkIP();
  const localUrl = `http://localhost:${port}`;
  const networkUrl = networkIP ? `http://${networkIP}:${port}` : null;
  
  // Get list of files in uploads directory
  let files = [];
  try {
    files = fs.readdirSync(uploadsDir).map(file => {
      const filePath = path.join(uploadsDir, file);
      const stats = fs.statSync(filePath);
      return {
        name: file,
        size: stats.size,
        date: stats.mtime
      };
    });
  } catch (err) {
    console.error('Error reading uploads directory:', err);
  }

  // Generate HTML for file list
  const fileListHTML = files.length > 0
    ? files.map(file => `
        <tr>
          <td>${file.name}</td>
          <td>${(file.size / 1024).toFixed(2)} KB</td>
          <td>${file.date.toLocaleString()}</td>
          <td><a href="/download/${encodeURIComponent(file.name)}" download>
                <button class="download-btn">Download</button>
              </a>
          </td>
        </tr>
      `).join('')
    : '<tr><td colspan="4">No files uploaded yet</td></tr>';

  res.send(`
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>File Uploader</title>
      <style>
        body {
          font-family: Arial, sans-serif;
          max-width: 1000px;
          margin: 0 auto;
          padding: 20px;
          background-color: #f5f5f5;
        }
        .upload-section {
          margin-bottom: 30px;
          padding: 25px;
          background: white;
          border-radius: 10px;
          box-shadow: 0 2px 10px rgba(0,0,0,0.1);
        }
        h1 {
          color: #333;
          text-align: center;
          margin-bottom: 30px;
        }
        h2 {
          color: #444;
          margin-top: 0;
          margin-bottom: 20px;
          padding-bottom: 10px;
          border-bottom: 2px solid #4CAF50;
        }
        button {
          background-color: #4CAF50;
          color: white;
          padding: 12px 20px;
          border: none;
          border-radius: 5px;
          cursor: pointer;
          font-size: 16px;
          margin-top: 10px;
          transition: background-color 0.3s;
        }
        button:hover {
          background-color: #45a049;
        }
        .download-section {
          margin-top: 40px;
          background: white;
          padding: 25px;
          border-radius: 10px;
          box-shadow: 0 2px 10px rgba(0,0,0,0.1);
        }
        table {
          width: 100%;
          border-collapse: collapse;
          margin-top: 20px;
        }
        th, td {
          border: 1px solid #ddd;
          padding: 12px;
          text-align: left;
        }
        th {
          background-color: #f2f2f2;
          font-weight: bold;
        }
        tr:nth-child(even) {
          background-color: #f9f9f9;
        }
        tr:hover {
          background-color: #f1f1f1;
        }
        .download-btn {
          background-color: #2196F3;
          margin: 0;
          padding: 8px 15px;
          font-size: 14px;
        }
        .download-btn:hover {
          background-color: #0b7dda;
        }
        input[type="file"] {
          padding: 10px;
          border: 1px solid #ddd;
          border-radius: 5px;
          background: white;
          width: 100%;
          max-width: 400px;
          margin-bottom: 10px;
        }
      </style>
    </head>
    <body>
      <h1>📁 File Sharer By Palak</h1>
      
      <div class="upload-section">
        <h2>📤 Upload Files</h2>
        <input type="file" id="fileInput" multiple />
        <button id="uploadFilesBtn">Upload Files</button>
      </div>
      
      <div class="upload-section">
        <h2>📂 Upload Folder</h2>
        <input type="file" id="folderInput" webkitdirectory directory multiple />
        <button id="uploadFolderBtn">Upload Folder</button>
      </div>

      <div class="download-section">
        <h2>📥 Download Files</h2>
        <table>
          <thead>
            <tr>
              <th>Filename</th>
              <th>Size</th>
              <th>Upload Date</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${fileListHTML}
          </tbody>
        </table>
      </div>

      <script>
        document.getElementById('uploadFilesBtn').addEventListener('click', async () => {
          const files = document.getElementById('fileInput').files;
          await uploadFiles(files);
        });

        document.getElementById('uploadFolderBtn').addEventListener('click', async () => {
          const files = document.getElementById('folderInput').files;
          await uploadFiles(files);
        });

        async function uploadFiles(files) {
          if (files.length === 0) {
            alert('Please select at least one file or folder');
            return;
          }

          for (const file of files) {
            const formData = new FormData();
            formData.append('file', file);

            try {
              const res = await fetch('/upload', {
                method: 'POST',
                body: formData,
              });

              const data = await res.json();
              console.log('Uploaded:', file.name);
            } catch (err) {
              console.error('Upload error:', err);
            }
          }

          // Refresh the page to show new files
          window.location.reload();
        }
      </script>
    </body>
    </html>
  `);
});

// Upload endpoint with CORS
app.post('/upload', cors(corsOptions), upload.single('file'), (req, res) => {
  res.json({ success: true });
});

// Individual file download endpoint
app.get('/download/:filename', cors(corsOptions), (req, res) => {
  const filename = req.params.filename;
  const filePath = path.join(uploadsDir, filename);

  // Check if file exists
  if (!fs.existsSync(filePath)) {
    return res.status(404).send('File not found');
  }

  // Set appropriate headers
  res.download(filePath, filename, (err) => {
    if (err) {
      console.error('Download error:', err);
      if (!res.headersSent) {
        res.status(500).send('Error downloading file');
      }
    }
  });
});

// Start server with increased header size
const server = http.createServer({ maxHeaderSize: 1024 * 1024 * 10 }, app);

server.listen(port, '0.0.0.0', async () => {
  const networkIP = getNetworkIP();
  const localUrl = `http://localhost:${port}`;
  const networkUrl = networkIP ? `http://${networkIP}:${port}` : null;
  
  console.log('\n🚀 File Uploader Server Started!\n');
  console.log(`- Local: \x1b[34m${localUrl}\x1b[0m`);
  
  if (networkUrl) {
    console.log(`- Network: \x1b[34m${networkUrl}\x1b[0m\n`);
    
    // Generate QR code for terminal display (ASCII art version)
    try {
      const qrCodeTerminal = await QRCode.toString(networkUrl, { 
        type: 'terminal',
        small: true 
      });
      console.log('📱 QR Code for Network Access:');
      console.log(qrCodeTerminal);
      console.log('\n📌 Scan this QR code with your mobile device to access the uploader');
    } catch (err) {
      console.log('Note: QR code display requires terminal that supports ASCII art');
    }
  } else {
    console.log('\n⚠️  Network IP not detected. QR code will not be generated.');
  }
  console.log('\n📁 Upload directory:', uploadsDir);
  console.log('\nPress Ctrl+C to stop the server\n');
});