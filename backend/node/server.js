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
const rooms = new Map();
const clients = new Map();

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
      client.ws.send(messageStr);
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

  room.history.push(message);

  if (room.history.length > MAX_HISTORY_LENGTH) {
    const oldLength = room.history.length;
    room.history = room.history.slice(-MAX_HISTORY_LENGTH);
    console.log(`房间 ${room.id} 历史记录已裁剪: ${oldLength} -> ${room.history.length}`);
  }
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

wss.on('connection', (ws) => {
  const clientId = uuidv4();
  const client = { id: clientId, ws, roomId: null, userName: null };
  clients.set(clientId, client);

  console.log(`新客户端连接: ${clientId}`);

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
        case 'clear_canvas':
          handleClearCanvas(client);
          break;
        case 'ping':
          ws.send(JSON.stringify({ type: 'pong', data: { timestamp: Date.now() } }));
          break;
        default:
          console.log(`未知消息类型: ${type}`);
      }
    } catch (error) {
      console.error('消息解析错误:', error);
    }
  });

  ws.on('close', () => {
    console.log(`客户端断开连接: ${clientId}`);
    handleLeaveRoom(client);
    clients.delete(clientId);
  });

  ws.on('error', (error) => {
    console.error(`WebSocket 错误 (${clientId}):`, error);
  });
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
    maxLength: MAX_HISTORY_LENGTH
  });
});

const PORT = process.env.PORT || 3001;

server.listen(PORT, () => {
  console.log(`绘画板服务器运行在 http://localhost:${PORT}`);
  console.log(`WebSocket 服务器运行在 ws://localhost:${PORT}`);
  console.log(`最大历史记录长度: ${MAX_HISTORY_LENGTH} 条`);
});
