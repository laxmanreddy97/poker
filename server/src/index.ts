import http from 'http';
import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import helmet from 'helmet';
import { Server } from 'socket.io';
import { RoomManager } from './rooms/roomManager';
import { registerSocketHandlers } from './sockets/handlers';

dotenv.config();

const PORT = Number(process.env.PORT ?? 3001);
const NODE_ENV = process.env.NODE_ENV ?? 'development';

function parseAllowedOrigins(): string[] {
  const configured = process.env.CLIENT_ORIGIN ?? '';
  const origins = configured
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (NODE_ENV !== 'production') {
    for (const devOrigin of [
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      'http://localhost:4173',
      'http://127.0.0.1:4173',
    ]) {
      if (!origins.includes(devOrigin)) {
        origins.push(devOrigin);
      }
    }
  }
  return origins;
}

const allowedOrigins = parseAllowedOrigins();

function isOriginAllowed(origin: string | undefined): boolean {
  if (!origin) return true; // Non-browser clients / health checks
  const normalized = origin.replace(/\/+$/, '');
  return allowedOrigins.includes(normalized);
}

const app = express();
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);
app.use(
  cors({
    origin(origin, callback) {
      if (isOriginAllowed(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`Origin ${origin} not allowed by CORS`));
      }
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '16kb' }));

const roomManager = new RoomManager();

app.get('/', (_req, res) => {
  res.json({
    service: 'POKER LAB Multiplayer Server',
    tagline: 'Play. Think. Outsmart.',
    status: 'ok',
    health: '/health',
  });
});

app.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    uptimeSec: Math.floor(process.uptime()),
    activeRooms: roomManager.getRoomCount(),
    timestamp: new Date().toISOString(),
  });
});

const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin(origin, callback) {
      if (isOriginAllowed(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`Origin ${origin} not allowed by Socket.IO CORS`));
      }
    },
    methods: ['GET', 'POST'],
    credentials: true,
  },
  pingInterval: 20_000,
  pingTimeout: 20_000,
  maxHttpBufferSize: 16 * 1024,
});

registerSocketHandlers(io, roomManager);

httpServer.listen(PORT, () => {
  console.log(
    `[POKER LAB] Server running on port ${PORT} (${NODE_ENV}) | Allowed origins: ${
      allowedOrigins.join(', ') || '(none)'
    }`
  );
});

const shutdown = () => {
  console.log('[POKER LAB] Shutting down gracefully...');
  roomManager.dispose();
  io.close(() => {
    httpServer.close(() => {
      process.exit(0);
    });
  });
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
