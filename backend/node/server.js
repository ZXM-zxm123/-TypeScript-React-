const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(cors());
app.use(express.json({ limit: '10mb' }));

const MAX_HISTORY_LENGTH = 200;
const PING_INTERVAL_MS = 30000;
const PONG_TIMEOUT_MS = 10000;
const rooms = new Map();
const clients = new Map();

let pingInterval = null;

function getRoomInfo(roomId) {
  const room = rooms.get(roomId);
  if (!room) return null;
  return {
    id: roomId,
    name: room.name,
    userCount: room.clients.size,
    createdAt: room.createdAt
  };
}

function broadcastToRoom(roomId, message, excludeClientId = null) {
  const room = rooms.get(roomId);
  if (!room) return;

  const messageStr = JSON.stringify(message);
  
  room.clients.forEach((client) => {
    if (client.id !== excludeClientId && client.ws.readyState === WebSocket.OPEN) {
      try {
        client.ws.send(messageStr);
      } catch (e) {
        console.error(`广播消息失败 (${client.id}):`, e.message);
      }
    }
  });
}

function addToHistory(room, message) {
  if (!room.history) {
    room.history = [];
  }

  if (message.type === 'canvas_cleared') {
    room.history = [message];
    console.log(`房间 ${room.id} 画布已清空，历史记录重置`);
    return;
  }

  if (message.type === 'path_end') {
    const startMsg = room.pendingPaths?.get(message.data.pathId);
    if (startMsg) {
      const completePath = {
        id: startMsg.data.pathId,
        points: startMsg.data.allPoints || [startMsg.data.point],
        color: startMsg.data.color,
        strokeWidth: startMsg.data.strokeWidth,
        type: startMsg.data.type,
        userId: startMsg.data.userId,
        timestamp: message.data.timestamp
      };
      
      room.history.push({
        type: 'draw',
        data: completePath
      });

      room.pendingPaths?.delete(message.data.pathId);
    }
  }

  if (room.history.length > MAX_HISTORY_LENGTH) {
    const oldLength = room.history.length;
    room.history = room.history.slice(-MAX_HISTORY_LENGTH);
    console.log(`房间 ${room.id} 历史记录已裁剪: ${oldLength} -> ${room.history.length}`);
  }
}

function startPingSystem() {
  if (pingInterval) {
    clearInterval(pingInterval);
  }

  pingInterval = setInterval(() => {
    const now = Date.now();
    
    clients.forEach((client, clientId) => {
      if (client.ws.readyState !== WebSocket.OPEN) {
        return;
      }

      if (client.lastPongTime && now - client.lastPongTime > PONG_TIMEOUT_MS) {
        console.log(`客户端 ${clientId} 心跳超时，关闭连接`);
        try {
          client.ws.terminate();
        } catch (e) {
          console.error(`终止连接失败:`, e.message);
        }
        return;
      }

      try {
        client.ws.ping();
        client.lastPingTime = now;
      } catch (e) {
        console.error(`发送 ping 失败 (${clientId}):`, e.message);
      }
    });
  }, PING_INTERVAL_MS);

  console.log(`心跳系统已启动，间隔 ${PING_INTERVAL_MS}ms，超时 ${PONG_TIMEOUT_MS}ms`);
}

function handleJoinRoom(client, data) {
  const { roomId, roomName, userName } = data;
  const actualRoomId = roomId || uuidv4().slice(0, 8);
  
  let room = rooms.get(actualRoomId);
  if (!room) {
    room = {
      id: actualRoomId,
      name: roomName || `房间 ${actualRoomId}`,
      clients: new Set(),
      history: [],
      pendingPaths: new Map(),
      createdAt: Date.now()
    };
    rooms.set(actualRoomId, room);
    console.log(`房间 ${actualRoomId} (${room.name}) 创建成功`);
  }

  client.roomId = actualRoomId;
  client.userName = userName || `用户 ${client.id.slice(0, 6)}`;
  room.clients.add(client);

  const historyToSend = [...room.history];
  console.log(`用户 ${client.userName} 加入房间 ${actualRoomId}，发送 ${historyToSend.length} 条历史记录`);

  client.ws.send(JSON.stringify({
    type: 'room_joined',
    data: {
      roomId: actualRoomId,
      roomName: room.name,
      userId: client.id,
      userName: client.userName,
      users: Array.from(room.clients).map(c => ({ id: c.id, name: c.userName })),
      history: historyToSend
    }
  }));

  broadcastToRoom(actualRoomId, {
    type: 'user_joined',
    data: {
      userId: client.id,
      userName: client.userName,
      users: Array.from(room.clients).map(c => ({ id: c.id, name: c.userName }))
    }
  }, client.id);

  console.log(`用户 ${client.userName} (${client.id}) 加入房间 ${actualRoomId}`);
}

function handleLeaveRoom(client) {
  if (!client.roomId) return;
  
  const room = rooms.get(client.roomId);
  if (!room) return;

  room.clients.delete(client);
  
  broadcastToRoom(client.roomId, {
    type: 'user_left',
    data: {
      userId: client.id,
      userName: client.userName,
      users: Array.from(room.clients).map(c => ({ id: c.id, name: c.userName }))
    }
  });

  console.log(`用户 ${client.userName} (${client.id}) 离开房间 ${client.roomId}`);

  if (room.clients.size === 0) {
    rooms.delete(client.roomId);
    console.log(`房间 ${client.roomId} 已清空，被销毁`);
  }

  client.roomId = null;
}

function handleDraw(client, data) {
  if (!client.roomId) return;
  
  const room = rooms.get(client.roomId);
  if (!room) return;

  const drawMessage = {
    type: 'draw',
    data: {
      ...data,
      userId: client.id,
      timestamp: Date.now()
    }
  };

  addToHistory(room, drawMessage);
  broadcastToRoom(client.roomId, drawMessage, client.id);
}

function handlePathStart(client, data) {
  if (!client.roomId) return;
  
  const room = rooms.get(client.roomId);
  if (!room) return;

  const pathStartMessage = {
    type: 'path_start',
    data: {
      ...data,
      userId: client.id,
      timestamp: Date.now()
    }
  };

  if (!room.pendingPaths) {
    room.pendingPaths = new Map();
  }
  room.pendingPaths.set(data.pathId, {
    ...pathStartMessage,
    data: {
      ...pathStartMessage.data,
      allPoints: [data.point]
    }
  });

  broadcastToRoom(client.roomId, pathStartMessage, client.id);
}

function handlePathContinue(client, data) {
  if (!client.roomId) return;
  
  const room = rooms.get(client.roomId);
  if (!room) return;

  const pendingPath = room.pendingPaths?.get(data.pathId);
  if (pendingPath && pendingPath.data.allPoints) {
    pendingPath.data.allPoints.push(...data.points);
  }

  const pathContinueMessage = {
    type: 'path_continue',
    data: {
      ...data,
      userId: client.id,
      timestamp: Date.now()
    }
  };

  broadcastToRoom(client.roomId, pathContinueMessage, client.id);
}

function handlePathEnd(client, data) {
  if (!client.roomId) return;
  
  const room = rooms.get(client.roomId);
  if (!room) return;

  const pathEndMessage = {
    type: 'path_end',
    data: {
      ...data,
      userId: client.id,
      timestamp: Date.now()
    }
  };

  addToHistory(room, pathEndMessage);
  broadcastToRoom(client.roomId, pathEndMessage, client.id);
}

function handleClearCanvas(client) {
  if (!client.roomId) return;
  
  const room = rooms.get(client.roomId);
  if (!room) return;

  const clearMessage = {
    type: 'canvas_cleared',
    data: { 
      userId: client.id,
      timestamp: Date.now()
    }
  };

  addToHistory(room, clearMessage);
  broadcastToRoom(client.roomId, clearMessage, client.id);

  console.log(`用户 ${client.userName} 清空了房间 ${client.roomId} 的画布`);
}

wss.on('connection', (ws, req) => {
  const clientId = uuidv4();
  const client = { 
    id: clientId, 
    ws, 
    roomId: null, 
    userName: null,
    lastPingTime: null,
    lastPongTime: Date.now()
  };
  clients.set(clientId, client);

  const ip = req.socket.remoteAddress || 'unknown';
  console.log(`新客户端连接: ${clientId} (${ip})`);

  ws.on('pong', () => {
    client.lastPongTime = Date.now();
  });

  ws.on('message', (message) => {
    try {
      const parsed = JSON.parse(message);
      const { type, data } = parsed;

      switch (type) {
        case 'join_room':
          handleJoinRoom(client, data);
          break;
        case 'leave_room':
          handleLeaveRoom(client);
          break;
        case 'draw':
          handleDraw(client, data);
          break;
        case 'path_start':
          handlePathStart(client, data);
          break;
        case 'path_continue':
          handlePathContinue(client, data);
          break;
        case 'path_end':
          handlePathEnd(client, data);
          break;
        case 'clear_canvas':
          handleClearCanvas(client);
          break;
        case 'ping':
          ws.send(JSON.stringify({ type: 'pong', data: { timestamp: Date.now() } }));
          break;
        case 'pong':
          client.lastPongTime = Date.now();
          break;
        default:
          console.log(`未知消息类型: ${type}`);
      }
    } catch (error) {
      console.error('消息解析错误:', error);
    }
  });

  ws.on('close', (code, reason) => {
    console.log(`客户端断开连接: ${clientId}, 代码: ${code}, 原因: ${reason}`);
    handleLeaveRoom(client);
    clients.delete(clientId);
  });

  ws.on('error', (error) => {
    console.error(`WebSocket 错误 (${clientId}):`, error);
  });
});

wss.on('listening', () => {
  console.log('WebSocket 服务器正在监听');
  startPingSystem();
});

wss.on('error', (error) => {
  console.error('WebSocket 服务器错误:', error);
});

app.get('/api/rooms', (req, res) => {
  const roomList = Array.from(rooms.keys()).map(id => getRoomInfo(id)).filter(Boolean);
  res.json({ success: true, rooms: roomList });
});

app.get('/api/rooms/:roomId', (req, res) => {
  const room = getRoomInfo(req.params.roomId);
  if (!room) {
    return res.status(404).json({ success: false, error: '房间不存在' });
  }
  res.json({ success: true, room });
});

app.get('/api/rooms/:roomId/history', (req, res) => {
  const room = rooms.get(req.params.roomId);
  if (!room) {
    return res.status(404).json({ success: false, error: '房间不存在' });
  }
  res.json({ 
    success: true, 
    history: room.history || [],
    count: (room.history || []).length,
    maxLength: MAX_HISTORY_LENGTH,
    pendingPaths: room.pendingPaths ? room.pendingPaths.size : 0
  });
});

app.get('/api/status', (req, res) => {
  res.json({
    success: true,
    uptime: process.uptime(),
    clients: clients.size,
    rooms: rooms.size,
    maxHistoryLength: MAX_HISTORY_LENGTH,
    pingInterval: PING_INTERVAL_MS,
    pongTimeout: PONG_TIMEOUT_MS
  });
});

const PORT = process.env.PORT || 3001;

process.on('SIGINT', () => {
  console.log('\n收到 SIGINT 信号，优雅关闭...');
  if (pingInterval) {
    clearInterval(pingInterval);
  }
  wss.close(() => {
    console.log('WebSocket 服务器已关闭');
    server.close(() => {
      console.log('HTTP 服务器已关闭');
      process.exit(0);
    });
  });
});

server.listen(PORT, () => {
  console.log(`绘画板服务器运行在 http://localhost:${PORT}`);
  console.log(`WebSocket 服务器运行在 ws://localhost:${PORT}`);
  console.log(`最大历史记录长度: ${MAX_HISTORY_LENGTH} 条`);
});
