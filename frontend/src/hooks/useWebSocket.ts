import { useRef, useEffect, useCallback, useState, useMemo } from 'react';
import type { 
  WebSocketMessage, 
  User, 
  DrawPath,
  PathStartData,
  PathContinueData,
  PathEndData,
  WebSocketMessageType
} from '../types';

const WS_URL = 'ws://localhost:3001';
const PING_INTERVAL_MS = 25000;
const PONG_TIMEOUT_MS = 10000;
const MAX_RECONNECT_ATTEMPTS = 10;
const RECONNECT_DELAY_BASE = 1000;

interface HistoryMessage {
  type: string;
  data: unknown;
}

interface WebSocketState {
  isConnected: boolean;
  isConnecting: boolean;
  userId: string | null;
  userName: string | null;
  roomId: string | null;
  roomName: string | null;
  users: User[];
  error: string | null;
  roomHistory: HistoryMessage[];
  ping: number;
  reconnectAttempts: number;
}

interface UseWebSocketReturn extends WebSocketState {
  send: (message: WebSocketMessage) => void;
  joinRoom: (roomId?: string, roomName?: string, userName?: string) => void;
  leaveRoom: () => void;
  sendDraw: (path: Omit<DrawPath, 'userId' | 'timestamp'>) => void;
  sendPathStart: (data: Omit<PathStartData, 'userId' | 'timestamp'>) => void;
  sendPathContinue: (data: Omit<PathContinueData, 'userId' | 'timestamp'>) => void;
  sendPathEnd: (data: Omit<PathEndData, 'userId' | 'timestamp'>) => void;
  clearCanvas: () => void;
  on: (type: WebSocketMessageType, handler: (data: unknown) => void) => () => void;
  clearRoomHistory: () => void;
  reconnect: () => void;
}

export function useWebSocket(): UseWebSocketReturn {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const messageQueueRef = useRef<WebSocketMessage[]>([]);
  const handlersRef = useRef<Map<string, Set<(data: unknown) => void>>>(new Map());
  
  const pingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pongTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pingStartTimeRef = useRef<number>(0);
  const reconnectAttemptsRef = useRef<number>(0);
  const isManualDisconnectRef = useRef<boolean>(false);

  const [state, setState] = useState<WebSocketState>({
    isConnected: false,
    isConnecting: false,
    userId: null,
    userName: null,
    roomId: null,
    roomName: null,
    users: [],
    error: null,
    roomHistory: [],
    ping: -1,
    reconnectAttempts: 0
  });

  const on = useCallback((type: WebSocketMessageType, handler: (data: unknown) => void) => {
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

  const stopPingTimer = useCallback(() => {
    if (pingTimerRef.current) {
      clearInterval(pingTimerRef.current);
      pingTimerRef.current = null;
    }
    if (pongTimeoutRef.current) {
      clearTimeout(pongTimeoutRef.current);
      pongTimeoutRef.current = null;
    }
  }, []);

  const startPingTimer = useCallback(() => {
    stopPingTimer();

    pingTimerRef.current = setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        pingStartTimeRef.current = Date.now();
        
        pongTimeoutRef.current = setTimeout(() => {
          console.warn('Pong 超时，连接可能已断开');
          setState(prev => ({ ...prev, ping: -1 }));
          wsRef.current?.close();
        }, PONG_TIMEOUT_MS);

        try {
          wsRef.current.send(JSON.stringify({ type: 'ping', data: { timestamp: Date.now() } }));
        } catch (e) {
          console.error('发送 ping 失败:', e);
        }
      }
    }, PING_INTERVAL_MS);
  }, [stopPingTimer]);

  const handlePong = useCallback((data?: unknown) => {
    if (pongTimeoutRef.current) {
      clearTimeout(pongTimeoutRef.current);
      pongTimeoutRef.current = null;
    }

    if (pingStartTimeRef.current > 0) {
      const rtt = Date.now() - pingStartTimeRef.current;
      setState(prev => ({ ...prev, ping: rtt }));
      pingStartTimeRef.current = 0;
    }
  }, []);

  const reconnect = useCallback(() => {
    if (reconnectAttemptsRef.current >= MAX_RECONNECT_ATTEMPTS) {
      console.error('达到最大重连次数，停止重连');
      setState(prev => ({ 
        ...prev, 
        error: '连接失败，请检查网络后刷新页面重试',
        isConnecting: false 
      }));
      return;
    }

    const delay = Math.min(
      RECONNECT_DELAY_BASE * Math.pow(2, reconnectAttemptsRef.current),
      10000
    );

    console.log(`尝试重连 (${reconnectAttemptsRef.current + 1}/${MAX_RECONNECT_ATTEMPTS})，等待 ${delay}ms...`);
    
    reconnectAttemptsRef.current++;
    setState(prev => ({ 
      ...prev, 
      reconnectAttempts: reconnectAttemptsRef.current,
      isConnecting: true 
    }));

    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
    }

    reconnectTimerRef.current = setTimeout(() => {
      connectInternal();
    }, delay);
  }, []);

  const connectInternal = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      return;
    }

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch (e) {
        // 忽略关闭错误
      }
      wsRef.current = null;
    }

    setState(prev => ({ ...prev, isConnecting: true }));

    try {
      const ws = new WebSocket(WS_URL);

      ws.onopen = () => {
        console.log('WebSocket 已连接');
        reconnectAttemptsRef.current = 0;
        
        setState(prev => ({ 
          ...prev, 
          isConnected: true, 
          isConnecting: false,
          error: null,
          reconnectAttempts: 0
        }));

        startPingTimer();

        while (messageQueueRef.current.length > 0) {
          const message = messageQueueRef.current.shift();
          if (message && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify(message));
          }
        }
      };

      ws.onclose = (event) => {
        console.log(`WebSocket 断开连接，代码: ${event.code}, 原因: ${event.reason}`);
        stopPingTimer();
        
        setState(prev => ({ 
          ...prev, 
          isConnected: false,
          isConnecting: false
        }));

        if (!isManualDisconnectRef.current && event.code !== 1000) {
          reconnect();
        }
        
        isManualDisconnectRef.current = false;
      };

      ws.onerror = (error) => {
        console.error('WebSocket 错误:', error);
        setState(prev => ({ ...prev, error: '连接错误' }));
      };

      ws.onmessage = (event) => {
        try {
          const message: WebSocketMessage = JSON.parse(event.data);
          
          switch (message.type) {
            case 'pong':
              handlePong(message.data);
              break;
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
      setState(prev => ({ ...prev, error: '连接失败', isConnecting: false }));
      reconnect();
    }
  }, [startPingTimer, stopPingTimer, handlePong, reconnect, invokeHandlers]);

  const send = useCallback((message: WebSocketMessage) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify(message));
      } catch (e) {
        console.error('发送消息失败:', e);
        messageQueueRef.current.push(message);
      }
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

  const sendPathStart = useCallback((data: Omit<PathStartData, 'userId' | 'timestamp'>) => {
    send({
      type: 'path_start',
      data
    });
  }, [send]);

  const sendPathContinue = useCallback((data: Omit<PathContinueData, 'userId' | 'timestamp'>) => {
    send({
      type: 'path_continue',
      data
    });
  }, [send]);

  const sendPathEnd = useCallback((data: Omit<PathEndData, 'userId' | 'timestamp'>) => {
    send({
      type: 'path_end',
      data
    });
  }, [send]);

  const clearCanvas = useCallback(() => {
    send({ type: 'clear_canvas' });
  }, [send]);

  useEffect(() => {
    connectInternal();

    return () => {
      stopPingTimer();
      
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
      }
      
      isManualDisconnectRef.current = true;
      wsRef.current?.close();
    };
  }, [connectInternal, stopPingTimer]);

  const returnValue = useMemo(() => ({
    ...state,
    send,
    joinRoom,
    leaveRoom,
    sendDraw,
    sendPathStart,
    sendPathContinue,
    sendPathEnd,
    clearCanvas,
    on,
    clearRoomHistory,
    reconnect
  }), [state, send, joinRoom, leaveRoom, sendDraw, sendPathStart, sendPathContinue, sendPathEnd, clearCanvas, on, clearRoomHistory, reconnect]);

  return returnValue;
}
