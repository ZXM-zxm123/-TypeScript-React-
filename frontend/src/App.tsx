import React, { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { DrawingCanvas, type DrawingCanvasRef } from './components/DrawingCanvas';
import { Toolbar } from './components/Toolbar';
import { RoomPanel } from './components/RoomPanel';
import { HistoryPanel } from './components/HistoryPanel';
import { useWebSocket } from './hooks/useWebSocket';
import { RealTimeDrawReceiver } from './utils/realTimeDraw';
import { pythonApi } from './services/api';
import type { 
  DrawingTool, 
  DrawPath, 
  DrawingHistory,
  Point,
  PathStartData,
  PathContinueData,
  PathEndData,
  IncomingPath
} from './types';
import './App.css';

const CANVAS_WIDTH = 800;
const CANVAS_HEIGHT = 600;
const DEFAULT_TOOL: DrawingTool = {
  type: 'pen',
  color: '#000000',
  strokeWidth: 4
};

interface HistoryMessage {
  type: string;
  data: unknown;
}

function generateId(): string {
  return Math.random().toString(36).substring(2, 11) + Date.now().toString(36);
}

export function App() {
  const [tool, setTool] = useState<DrawingTool>(DEFAULT_TOOL);
  const [history, setHistory] = useState<DrawingHistory[]>(() => {
    try {
      const saved = localStorage.getItem('drawing-history');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [isGeneratingThumbnail, setIsGeneratingThumbnail] = useState(false);

  const canvasRef = useRef<DrawingCanvasRef>(null);
  const ws = useWebSocket();
  const isReplayingHistoryRef = useRef(false);
  const incomingPathsRef = useRef<Map<string, IncomingPath>>(new Map());

  const drawReceiver = useMemo(() => {
    const receiver = new RealTimeDrawReceiver({
      onPathStart: (pathId: string, path: DrawPath) => {
        console.log(`[接收] 路径开始: ${pathId}, 颜色: ${path.color}`);
        incomingPathsRef.current.set(pathId, {
          ...path,
          isComplete: false
        });
        canvasRef.current?.addPathStart(
          pathId,
          path.points[0],
          path.color,
          path.strokeWidth,
          path.type
        );
      },
      onPathUpdate: (pathId: string, newPoints: Point[]) => {
        console.log(`[接收] 路径继续: ${pathId}, 新增 ${newPoints.length} 个点`);
        canvasRef.current?.addPathContinue(pathId, newPoints);
        
        const existingPath = incomingPathsRef.current.get(pathId);
        if (existingPath) {
          existingPath.points.push(...newPoints);
        }
      },
      onPathComplete: (pathId: string, path: DrawPath) => {
        console.log(`[接收] 路径完成: ${pathId}, 总点数: ${path.points.length}`);
        const completedPath = canvasRef.current?.addPathEnd(pathId);
        if (completedPath) {
          incomingPathsRef.current.delete(pathId);
        }
      },
      onClearCanvas: () => {
        console.log(`[接收] 清空画布`);
        canvasRef.current?.clear();
        incomingPathsRef.current.clear();
      }
    });
    return receiver;
  }, []);

  useEffect(() => {
    return () => {
      drawReceiver.dispose();
    };
  }, [drawReceiver]);

  useEffect(() => {
    try {
      localStorage.setItem('drawing-history', JSON.stringify(history));
    } catch (e) {
      console.warn('保存历史记录失败:', e);
    }
  }, [history]);

  const replayHistory = useCallback((historyMessages: HistoryMessage[]) => {
    if (!canvasRef.current || historyMessages.length === 0) {
      return;
    }

    isReplayingHistoryRef.current = true;
    console.log(`开始重放 ${historyMessages.length} 条历史记录...`);

    canvasRef.current.clear();
    incomingPathsRef.current.clear();

    historyMessages.forEach((msg, index) => {
      try {
        if (msg.type === 'canvas_cleared') {
          canvasRef.current?.clear();
          console.log(`[历史 ${index + 1}] 清空画布`);
        } else if (msg.type === 'draw') {
          const drawData = msg.data as DrawPath;
          canvasRef.current?.addPath(drawData);
          console.log(`[历史 ${index + 1}] 绘制完整路径: ${drawData.id}, 点数: ${drawData.points?.length || 0}`);
        }
      } catch (error) {
        console.error(`重放历史记录 ${index} 失败:`, error);
      }
    });

    console.log(`历史记录重放完成`);
    isReplayingHistoryRef.current = false;
  }, []);

  useEffect(() => {
    if (ws.roomHistory.length > 0 && canvasRef.current) {
      console.log(`检测到房间历史记录: ${ws.roomHistory.length} 条`);
      replayHistory(ws.roomHistory);
    }
  }, [ws.roomHistory, replayHistory]);

  useEffect(() => {
    const unsubDraw = ws.on('draw', (data) => {
      if (isReplayingHistoryRef.current) {
        return;
      }
      
      const drawData = data as DrawPath & { userId?: string };
      if (drawData.userId !== ws.userId && canvasRef.current) {
        console.log(`收到完整绘制消息: ${drawData.id}`);
        drawReceiver.receiveCompleteDraw(drawData);
      }
    });

    const unsubPathStart = ws.on('path_start', (data) => {
      if (isReplayingHistoryRef.current) {
        return;
      }
      
      const startData = data as PathStartData;
      if (startData.userId !== ws.userId) {
        console.log(`收到 path_start: ${startData.pathId}`);
        drawReceiver.receivePathStart(startData);
      }
    });

    const unsubPathContinue = ws.on('path_continue', (data) => {
      if (isReplayingHistoryRef.current) {
        return;
      }
      
      const continueData = data as PathContinueData;
      if (continueData.userId !== ws.userId) {
        console.log(`收到 path_continue: ${continueData.pathId}, ${continueData.points.length} 个点`);
        drawReceiver.receivePathContinue(continueData);
      }
    });

    const unsubPathEnd = ws.on('path_end', (data) => {
      if (isReplayingHistoryRef.current) {
        return;
      }
      
      const endData = data as PathEndData;
      if (endData.userId !== ws.userId) {
        console.log(`收到 path_end: ${endData.pathId}`);
        drawReceiver.receivePathEnd(endData);
      }
    });

    const unsubClear = ws.on('canvas_cleared', (data) => {
      if (isReplayingHistoryRef.current) {
        return;
      }
      
      const clearData = data as { userId?: string };
      if (clearData.userId !== ws.userId) {
        drawReceiver.receiveClearCanvas();
      }
    });

    return () => {
      unsubDraw();
      unsubPathStart();
      unsubPathContinue();
      unsubPathEnd();
      unsubClear();
    };
  }, [ws, ws.userId, drawReceiver]);

  const handlePathStart = useCallback((pathId: string, point: Point) => {
    if (ws.roomId) {
      console.log(`[发送] path_start: ${pathId}`);
      ws.sendPathStart({
        pathId,
        point,
        color: tool.type === 'eraser' ? '#ffffff' : tool.color,
        strokeWidth: tool.strokeWidth,
        type: tool.type
      });
    }
  }, [ws, tool]);

  const handlePathContinue = useCallback((pathId: string, points: Point[]) => {
    if (ws.roomId && points.length > 0) {
      console.log(`[发送] path_continue: ${pathId}, ${points.length} 个点`);
      ws.sendPathContinue({
        pathId,
        points
      });
    }
  }, [ws]);

  const handlePathEnd = useCallback((pathId: string, path: DrawPath) => {
    if (ws.roomId) {
      console.log(`[发送] path_end: ${pathId}`);
      ws.sendPathEnd({
        pathId
      });
    }
  }, [ws]);

  const handlePathComplete = useCallback((path: DrawPath) => {
    // 完整路径现在通过 path_end 发送，这里不需要再发送 draw
  }, []);

  const handleToolChange = useCallback((newTool: DrawingTool) => {
    setTool(newTool);
  }, []);

  const handleClear = useCallback(() => {
    if (ws.roomId) {
      ws.clearCanvas();
    }
    canvasRef.current?.clear();
    incomingPathsRef.current.clear();
  }, [ws]);

  const handleExport = useCallback(() => {
    const imageData = canvasRef.current?.exportImage();
    if (!imageData) return;

    const link = document.createElement('a');
    link.download = `drawing-${Date.now()}.png`;
    link.href = imageData;
    link.click();
  }, []);

  const handleSaveHistory = useCallback(async () => {
    const imageData = canvasRef.current?.exportImage();
    if (!imageData) return;

    setIsGeneratingThumbnail(true);

    try {
      const result = await pythonApi.generateThumbnail(imageData, 200, 150);

      if (result.success && result.thumbnail) {
        const newHistoryItem: DrawingHistory = {
          id: generateId(),
          thumbnail: result.thumbnail,
          fullImage: imageData,
          createdAt: Date.now(),
          roomId: ws.roomId || undefined
        };

        setHistory(prev => [newHistoryItem, ...prev.slice(0, 19)]);
      } else {
        const canvas = canvasRef.current?.getCanvas();
        if (canvas) {
          const tempCanvas = document.createElement('canvas');
          tempCanvas.width = 200;
          tempCanvas.height = 150;
          const ctx = tempCanvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(canvas, 0, 0, 200, 150);
            const thumbnail = tempCanvas.toDataURL('image/jpeg', 0.7);

            const newHistoryItem: DrawingHistory = {
              id: generateId(),
              thumbnail,
              fullImage: imageData,
              createdAt: Date.now(),
              roomId: ws.roomId || undefined
            };

            setHistory(prev => [newHistoryItem, ...prev.slice(0, 19)]);
          }
        }
      }
    } catch (error) {
      console.error('保存历史记录失败:', error);
    } finally {
      setIsGeneratingThumbnail(false);
    }
  }, [ws.roomId]);

  const handleHistorySelect = useCallback((item: DrawingHistory) => {
    const canvas = canvasRef.current?.getCanvas();
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
    };
    img.src = item.fullImage;
  }, []);

  const handleHistoryDelete = useCallback((id: string) => {
    setHistory(prev => prev.filter(item => item.id !== id));
  }, []);

  const handleJoinRoom = useCallback((roomId?: string, roomName?: string, userName?: string) => {
    ws.joinRoom(roomId, roomName, userName);
  }, [ws]);

  const handleLeaveRoom = useCallback(() => {
    ws.leaveRoom();
  }, [ws]);

  return (
    <div className="app">
      <header className="app-header">
        <h1>🎨 协作绘画板</h1>
        <div className="app-status">
          <span className={`connection-badge ${ws.isConnected ? 'connected' : 'disconnected'}`}>
            {ws.isConnected ? '● 已连接' : ws.isConnecting ? '○ 连接中...' : '○ 断开连接'}
          </span>
          {ws.ping >= 0 && (
            <span className={`ping-badge ${ws.ping < 100 ? 'good' : ws.ping < 300 ? 'medium' : 'bad'}`}>
              延迟: {ws.ping}ms
            </span>
          )}
          {ws.roomId && (
            <span className="room-badge">
              房间: {ws.roomName || ws.roomId}
              {ws.roomHistory.length > 0 && ` (${ws.roomHistory.length} 条历史)`}
            </span>
          )}
          {ws.reconnectAttempts > 0 && (
            <span className="reconnect-badge">
              重连中 ({ws.reconnectAttempts}/{10})
            </span>
          )}
        </div>
      </header>

      <div className="app-main">
        <aside className="app-sidebar left">
          <RoomPanel
            isConnected={ws.isConnected}
            roomId={ws.roomId}
            roomName={ws.roomName}
            users={ws.users}
            userName={ws.userName}
            onJoinRoom={handleJoinRoom}
            onLeaveRoom={handleLeaveRoom}
          />
        </aside>

        <main className="app-center">
          <Toolbar
            tool={tool}
            onToolChange={handleToolChange}
            onClear={handleClear}
            onExport={handleExport}
            onSaveHistory={handleSaveHistory}
            disabled={!canvasRef.current}
          />

          <div className="canvas-container">
            <DrawingCanvas
              ref={canvasRef}
              width={CANVAS_WIDTH}
              height={CANVAS_HEIGHT}
              backgroundColor="#ffffff"
              tool={tool}
              onPathStart={handlePathStart}
              onPathContinue={handlePathContinue}
              onPathEnd={handlePathEnd}
              onPathComplete={handlePathComplete}
            />
          </div>

          <div className="canvas-info">
            <span>画布: {CANVAS_WIDTH} × {CANVAS_HEIGHT}</span>
            <span className="tool-info">
              当前工具: {tool.type === 'pen' ? '画笔' : '橡皮擦'}
              {tool.type === 'pen' && ` · 颜色: ${tool.color}`}
              {' · 粗细: '}
              <span
                style={{
                  display: 'inline-block',
                  width: `${Math.min(tool.strokeWidth * 2, 16)}px`,
                  height: `${Math.min(tool.strokeWidth * 2, 16)}px`,
                  borderRadius: '50%',
                  backgroundColor: tool.type === 'pen' ? tool.color : '#ccc',
                  verticalAlign: 'middle'
                }}
              />
              <span> {tool.strokeWidth}px</span>
            </span>
            {ws.roomId && (
              <span className="realtime-info">
                📡 实时同步已启用
              </span>
            )}
          </div>
        </main>

        <aside className="app-sidebar right">
          <HistoryPanel
            history={history}
            onSelect={handleHistorySelect}
            onDelete={handleHistoryDelete}
            isLoading={isGeneratingThumbnail}
          />
        </aside>
      </div>

      <footer className="app-footer">
        <p>提示: 创建或加入房间后即可与他人实时协作绘画。绘制过程会实时同步给房间内所有用户。</p>
      </footer>
    </div>
  );
}
