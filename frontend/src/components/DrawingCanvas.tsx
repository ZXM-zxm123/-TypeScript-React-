import React, { useRef, useEffect, useCallback, forwardRef, useImperativeHandle } from 'react';
import { CanvasRenderer } from '../utils/canvasRenderer';
import type { Point, DrawPath, CanvasConfig, DrawingTool } from '../types';

export interface DrawingCanvasRef {
  clear: () => void;
  exportImage: () => string;
  getCanvas: () => HTMLCanvasElement;
  addPath: (path: DrawPath) => void;
  addPathStart: (pathId: string, point: Point, color: string, strokeWidth: number, type: 'pen' | 'eraser') => void;
  addPathContinue: (pathId: string, points: Point[]) => void;
  addPathEnd: (pathId: string) => DrawPath | null;
  getRenderer: () => CanvasRenderer | null;
}

interface DrawingCanvasProps {
  width?: number;
  height?: number;
  backgroundColor?: string;
  tool: DrawingTool;
  onPathStart?: (pathId: string, point: Point) => void;
  onPathContinue?: (pathId: string, points: Point[]) => void;
  onPathEnd?: (pathId: string, path: DrawPath) => void;
  onPathComplete?: (path: DrawPath) => void;
  disabled?: boolean;
  className?: string;
}

const DEFAULT_CONFIG: CanvasConfig = {
  width: 800,
  height: 600,
  backgroundColor: '#ffffff'
};

function generatePathId(): string {
  return Math.random().toString(36).substring(2, 15) + Date.now().toString(36);
}

export const DrawingCanvas = forwardRef<DrawingCanvasRef, DrawingCanvasProps>((props, ref) => {
  const {
    width = DEFAULT_CONFIG.width,
    height = DEFAULT_CONFIG.height,
    backgroundColor = DEFAULT_CONFIG.backgroundColor,
    tool,
    onPathStart,
    onPathContinue,
    onPathEnd,
    onPathComplete,
    disabled = false,
    className = ''
  } = props;

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<CanvasRenderer | null>(null);
  const isDrawingRef = useRef(false);
  const currentPathIdRef = useRef<string | null>(null);
  const pendingPointsRef = useRef<Point[]>([]);

  const getCanvasPoint = useCallback((e: React.MouseEvent | React.TouchEvent): Point => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };

    const rect = canvas.getBoundingClientRect();
    let clientX: number, clientY: number;

    if ('touches' in e) {
      e.preventDefault();
      clientX = e.touches[0].clientX;
      clientY = e.touches[0].clientY;
    } else {
      clientX = e.clientX;
      clientY = e.clientY;
    }

    const scaleX = width / rect.width;
    const scaleY = height / rect.height;

    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
      pressure: 'pressure' in e ? (e as unknown as { pressure: number }).pressure : 1
    };
  }, [width, height]);

  const handleStart = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    if (disabled || !rendererRef.current) return;

    isDrawingRef.current = true;
    const point = getCanvasPoint(e);
    const pathId = generatePathId();
    currentPathIdRef.current = pathId;
    pendingPointsRef.current = [point];

    const color = tool.type === 'eraser' ? '#ffffff' : tool.color;
    rendererRef.current.startPath(point, color, tool.strokeWidth, tool.type);

    onPathStart?.(pathId, point);
  }, [disabled, tool, getCanvasPoint, onPathStart]);

  const handleMove = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    if (!isDrawingRef.current || disabled || !rendererRef.current) return;

    const point = getCanvasPoint(e);
    rendererRef.current.continuePath(point);
    pendingPointsRef.current.push(point);

    if (pendingPointsRef.current.length >= 5) {
      const pointsToSend = [...pendingPointsRef.current];
      pendingPointsRef.current = [];
      
      if (currentPathIdRef.current && onPathContinue) {
        onPathContinue(currentPathIdRef.current, pointsToSend);
      }
    }
  }, [disabled, getCanvasPoint, onPathContinue]);

  const handleEnd = useCallback(() => {
    if (!isDrawingRef.current || !rendererRef.current) return;

    isDrawingRef.current = false;
    const pathId = currentPathIdRef.current;
    
    if (pendingPointsRef.current.length > 0 && pathId && onPathContinue) {
      onPathContinue(pathId, [...pendingPointsRef.current]);
      pendingPointsRef.current = [];
    }

    const path = rendererRef.current.endPath();

    if (path && pathId) {
      onPathEnd?.(pathId, path);
      onPathComplete?.(path);
    }

    currentPathIdRef.current = null;
  }, [onPathEnd, onPathComplete]);

  const addPathStart = useCallback((
    pathId: string, 
    point: Point, 
    color: string, 
    strokeWidth: number, 
    type: 'pen' | 'eraser'
  ) => {
    if (!rendererRef.current) return;
    rendererRef.current.startPath(point, color, strokeWidth, type);
  }, []);

  const addPathContinue = useCallback((pathId: string, points: Point[]) => {
    if (!rendererRef.current) return;
    points.forEach(point => {
      rendererRef.current?.continuePath(point);
    });
  }, []);

  const addPathEnd = useCallback((pathId: string): DrawPath | null => {
    if (!rendererRef.current) return null;
    return rendererRef.current.endPath();
  }, []);

  useImperativeHandle(ref, () => ({
    clear: () => {
      if (rendererRef.current) {
        rendererRef.current.clear();
      }
    },
    exportImage: (): string => {
      if (!rendererRef.current) return '';
      return rendererRef.current.toDataURL('image/png');
    },
    getCanvas: (): HTMLCanvasElement => {
      return canvasRef.current!;
    },
    addPath: (path: DrawPath) => {
      if (rendererRef.current) {
        rendererRef.current.addPath(path);
      }
    },
    addPathStart,
    addPathContinue,
    addPathEnd,
    getRenderer: (): CanvasRenderer | null => {
      return rendererRef.current;
    }
  }));

  useEffect(() => {
    if (!canvasRef.current) return;

    rendererRef.current = new CanvasRenderer(canvasRef.current, {
      width,
      height,
      backgroundColor
    });

    return () => {
      rendererRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (rendererRef.current) {
      rendererRef.current.setConfig({ backgroundColor });
    }
  }, [backgroundColor]);

  return (
    <canvas
      ref={canvasRef}
      className={`drawing-canvas ${className}`}
      style={{
        cursor: tool.type === 'eraser' ? 'crosshair' : 'crosshair',
        touchAction: 'none'
      }}
      onMouseDown={handleStart}
      onMouseMove={handleMove}
      onMouseUp={handleEnd}
      onMouseLeave={handleEnd}
      onTouchStart={handleStart}
      onTouchMove={handleMove}
      onTouchEnd={handleEnd}
    />
  );
});

DrawingCanvas.displayName = 'DrawingCanvas';
