import { useRef, useEffect, useCallback, useState, useMemo } from 'react';
import type { WebSocketMessage, User, DrawPath } from '../types';

const WS_URL = 'ws://localhost:3001';

interface HistoryMessage {
  type: string;
  data: unknown;
}

interface WebSocketState {
  isConnected: boolean;
  userId: string | null;
  userName: string | null;
  roomId: string | null;
  roomName: string | null;
  users: User[];
  error: string | null;
  roomHistory: HistoryMessage[];
}

interface UseWebSocketReturn extends WebSocketState {
  send: (message: WebSocketMessage) => void;
  joinRoom: (roomId?: string, roomName?: string, userName?: string) => void;
  leaveRoom: () => void;
  sendDraw: (path: Omit<DrawPath, 'userId' | 'timestamp'>) => void;
  clearCanvas: () => void;
  on: (type: string, handler: (data: unknown) => void) => () => void;
  clearRoomHistory: () => void;
}

export function useWebSocket(): UseWebSocketReturn {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const messageQueueRef = useRef<WebSocketMessage[]>([]);
  const handlersRef = useRef<Map<string, Set<(data: unknown) => void>>>(new Map());

  const [state, setState] = useState<WebSocketState>({
    isConnected: false,
    userId: null,
    userName: null,
    roomId: null,
    roomName: null,
    users: [],
    error: null,
    roomHistory: []
  });

  const on = useCallback((type: string, handler: (data: unknown) => void) => {
    const handlers = handlersRef.current;
    if (!handlers.has(type)) {
      handlers.set(type, new Set());
    }
    handlers.get(type)?.add(handler);

    return () => {
      handlers.get(type)?.delete(handler);
    };
  }, []);

  const invokeHandlers = useCallback((type: string, data: unknown) => {
    const handlers = handlersRef.current;
    const typeHandlers = handlers.get(type);
    if (typeHandlers) {
      typeHandlers.forEach(h => {
        try {
          h(data);
        } catch (e) {
          console.error('消息处理器错误:', e);
        }
      });
    }
  }, []);

  const clearRoomHistory = useCallback(() => {
    setState(prev => ({ ...prev, roomHistory: [] }));
  }, []);

  const connect = useCallback(() => {
    try {
      const ws = new WebSocket(WS_URL);

      ws.onopen = () => {
        console.log('WebSocket 已连接');
        setState(prev => ({ ...prev, isConnected: true, error: null }));

        while (messageQueueRef.current.length > 0) {
          const message = messageQueueRef.current.shift();
          if (message) {
            ws.send(JSON.stringify(message));
          }
        }
      };

      ws.onclose = () => {
        console.log('WebSocket 断开连接');
        setState(prev => ({ ...prev, isConnected: false }));

        if (!reconnectTimerRef.current) {
          reconnectTimerRef.current = setTimeout(() => {
            reconnectTimerRef.current = null;
            connect();
          }, 3000);
        }
      };

      ws.onerror = (error) => {
        console.error('WebSocket 错误:', error);
        setState(prev => ({ ...prev, error: '连接错误' }));
      };

      ws.onmessage = (event) => {
        try {
          const message: WebSocketMessage = JSON.parse(event.data);
          console.log('收到消息:', message.type);

          switch (message.type) {
            case 'room_joined': {
              const data = message.data as {
                roomId: string;
                roomName: string;
                userId: string;
                userName: string;
                users: User[];
                history: HistoryMessage[];
              };
              
              const receivedHistory = data.history || [];
              console.log(`收到房间历史记录: ${receivedHistory.length} 条`);
              
              setState(prev => ({
                ...prev,
                roomId: data.roomId,
                roomName: data.roomName,
                userId: data.userId,
                userName: data.userName,
                users: data.users,
                roomHistory: receivedHistory
              }));
              break;
            }
            case 'user_joined': {
              const data = message.data as { users: User[]; userId: string; userName: string };
              setState(prev => ({ ...prev, users: data.users }));
              break;
            }
            case 'user_left': {
              const data = message.data as { users: User[]; userId: string; userName: string };
              setState(prev => ({ ...prev, users: data.users }));
              break;
            }
          }

          invokeHandlers(message.type, message.data);

        } catch (error) {
          console.error('消息解析错误:', error);
        }
      };

      wsRef.current = ws;
    } catch (error) {
      console.error('连接失败:', error);
      setState(prev => ({ ...prev, error: '连接失败' }));
    }
  }, [invokeHandlers]);

  const send = useCallback((message: WebSocketMessage) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(message));
    } else {
      messageQueueRef.current.push(message);
    }
  }, []);

  const joinRoom = useCallback((roomId?: string, roomName?: string, userName?: string) => {
    setState(prev => ({ ...prev, roomHistory: [] }));
    send({
      type: 'join_room',
      data: { roomId, roomName, userName }
    });
  }, [send]);

  const leaveRoom = useCallback(() => {
    send({ type: 'leave_room' });
    setState(prev => ({
      ...prev,
      roomId: null,
      roomName: null,
      users: [],
      roomHistory: []
    }));
  }, [send]);

  const sendDraw = useCallback((path: Omit<DrawPath, 'userId' | 'timestamp'>) => {
    send({
      type: 'draw',
      data: path
    });
  }, [send]);

  const clearCanvas = useCallback(() => {
    send({ type: 'clear_canvas' });
  }, [send]);

  useEffect(() => {
    connect();

    return () => {
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
      }
      wsRef.current?.close();
    };
  }, [connect]);

  const returnValue = useMemo(() => ({
    ...state,
    send,
    joinRoom,
    leaveRoom,
    sendDraw,
    clearCanvas,
    on,
    clearRoomHistory
  }), [state, send, joinRoom, leaveRoom, sendDraw, clearCanvas, on, clearRoomHistory]);

  return returnValue;
}
