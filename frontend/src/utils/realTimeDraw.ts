import type { Point, PathStartData, PathContinueData, PathEndData, DrawPath, IncomingPath } from '../types';

const SEND_INTERVAL_MS = 20;
const BATCH_POINT_THRESHOLD = 5;

function generatePathId(): string {
  return Math.random().toString(36).substring(2, 15) + Date.now().toString(36);
}

export interface RealTimeDrawSenderOptions {
  sendInterval?: number;
  batchThreshold?: number;
  onSendPathStart?: (data: PathStartData) => void;
  onSendPathContinue?: (data: PathContinueData) => void;
  onSendPathEnd?: (data: PathEndData) => void;
  onSendCompletePath?: (path: DrawPath) => void;
}

export class RealTimeDrawSender {
  private currentPathId: string | null = null;
  private currentPath: DrawPath | null = null;
  private pendingPoints: Point[] = [];
  private lastSendTime: number = 0;
  private sendTimer: ReturnType<typeof setTimeout> | null = null;
  
  private sendInterval: number;
  private batchThreshold: number;
  
  private onSendPathStart?: (data: PathStartData) => void;
  private onSendPathContinue?: (data: PathContinueData) => void;
  private onSendPathEnd?: (data: PathEndData) => void;
  private onSendCompletePath?: (path: DrawPath) => void;

  constructor(options: RealTimeDrawSenderOptions = {}) {
    this.sendInterval = options.sendInterval || SEND_INTERVAL_MS;
    this.batchThreshold = options.batchThreshold || BATCH_POINT_THRESHOLD;
    this.onSendPathStart = options.onSendPathStart;
    this.onSendPathContinue = options.onSendPathContinue;
    this.onSendPathEnd = options.onSendPathEnd;
    this.onSendCompletePath = options.onSendCompletePath;
  }

  startPath(
    point: Point,
    color: string,
    strokeWidth: number,
    type: 'pen' | 'eraser'
  ): string {
    const pathId = generatePathId();
    
    this.currentPathId = pathId;
    this.currentPath = {
      id: pathId,
      points: [point],
      color,
      strokeWidth,
      type
    };
    this.pendingPoints = [];
    this.lastSendTime = Date.now();

    const startData: PathStartData = {
      pathId,
      point,
      color,
      strokeWidth,
      type,
      timestamp: Date.now()
    };

    this.onSendPathStart?.(startData);

    return pathId;
  }

  continuePath(point: Point): void {
    if (!this.currentPathId || !this.currentPath) {
      return;
    }

    this.currentPath.points.push(point);
    this.pendingPoints.push(point);

    const now = Date.now();
    const timeSinceLastSend = now - this.lastSendTime;
    const shouldSendNow = 
      this.pendingPoints.length >= this.batchThreshold ||
      timeSinceLastSend >= this.sendInterval;

    if (shouldSendNow) {
      this.flushPendingPoints();
    } else if (!this.sendTimer) {
      this.sendTimer = setTimeout(() => {
        this.flushPendingPoints();
      }, this.sendInterval - timeSinceLastSend);
    }
  }

  private flushPendingPoints(): void {
    if (this.sendTimer) {
      clearTimeout(this.sendTimer);
      this.sendTimer = null;
    }

    if (!this.currentPathId || this.pendingPoints.length === 0) {
      return;
    }

    const pointsToSend = [...this.pendingPoints];
    this.pendingPoints = [];
    this.lastSendTime = Date.now();

    const continueData: PathContinueData = {
      pathId: this.currentPathId,
      points: pointsToSend,
      timestamp: Date.now()
    };

    this.onSendPathContinue?.(continueData);
  }

  endPath(): DrawPath | null {
    if (this.sendTimer) {
      clearTimeout(this.sendTimer);
      this.sendTimer = null;
    }

    if (this.pendingPoints.length > 0 && this.currentPathId) {
      const continueData: PathContinueData = {
        pathId: this.currentPathId,
        points: [...this.pendingPoints],
        timestamp: Date.now()
      };
      this.onSendPathContinue?.(continueData);
      this.pendingPoints = [];
    }

    const path = this.currentPath;

    if (this.currentPathId) {
      const endData: PathEndData = {
        pathId: this.currentPathId,
        timestamp: Date.now()
      };
      this.onSendPathEnd?.(endData);

      if (path && path.points.length > 1) {
        this.onSendCompletePath?.(path);
      }
    }

    this.currentPathId = null;
    this.currentPath = null;

    return path && path.points.length > 1 ? path : null;
  }

  cancelPath(): void {
    if (this.sendTimer) {
      clearTimeout(this.sendTimer);
      this.sendTimer = null;
    }

    this.currentPathId = null;
    this.currentPath = null;
    this.pendingPoints = [];
  }

  isDrawing(): boolean {
    return this.currentPathId !== null;
  }

  getCurrentPathId(): string | null {
    return this.currentPathId;
  }
}

export interface RealTimeDrawReceiverOptions {
  onPathStart?: (pathId: string, path: DrawPath) => void;
  onPathUpdate?: (pathId: string, newPoints: Point[]) => void;
  onPathComplete?: (pathId: string, path: DrawPath) => void;
  onClearCanvas?: () => void;
}

export class RealTimeDrawReceiver {
  private activePaths: Map<string, IncomingPath> = new Map();
  private renderQueue: Array<{ type: string; data: unknown }> = [];
  private animationFrameId: number | null = null;
  private isProcessing: boolean = false;

  private onPathStart?: (pathId: string, path: DrawPath) => void;
  private onPathUpdate?: (pathId: string, newPoints: Point[]) => void;
  private onPathComplete?: (pathId: string, path: DrawPath) => void;
  private onClearCanvas?: () => void;

  constructor(options: RealTimeDrawReceiverOptions = {}) {
    this.onPathStart = options.onPathStart;
    this.onPathUpdate = options.onPathUpdate;
    this.onPathComplete = options.onPathComplete;
    this.onClearCanvas = options.onClearCanvas;
  }

  receivePathStart(data: PathStartData): void {
    const path: IncomingPath = {
      id: data.pathId,
      points: [data.point],
      color: data.color,
      strokeWidth: data.strokeWidth,
      type: data.type,
      userId: data.userId,
      isComplete: false
    };

    this.activePaths.set(data.pathId, path);

    this.queueRender('path_start', {
      pathId: data.pathId,
      path: { ...path, timestamp: data.timestamp }
    });
  }

  receivePathContinue(data: PathContinueData): void {
    const path = this.activePaths.get(data.pathId);
    if (!path) {
      console.warn(`收到未知路径的继续数据: ${data.pathId}`);
      return;
    }

    path.points.push(...data.points);

    this.queueRender('path_continue', {
      pathId: data.pathId,
      newPoints: data.points
    });
  }

  receivePathEnd(data: PathEndData): void {
    const path = this.activePaths.get(data.pathId);
    if (!path) {
      console.warn(`收到未知路径的结束数据: ${data.pathId}`);
      return;
    }

    path.isComplete = true;

    this.queueRender('path_end', {
      pathId: data.pathId,
      path: { ...path, timestamp: data.timestamp }
    });

    this.activePaths.delete(data.pathId);
  }

  receiveCompleteDraw(data: DrawPath): void {
    this.queueRender('complete_draw', data);
  }

  receiveClearCanvas(): void {
    this.activePaths.clear();
    this.queueRender('clear_canvas', null);
  }

  private queueRender(type: string, data: unknown): void {
    this.renderQueue.push({ type, data });
    this.scheduleRender();
  }

  private scheduleRender(): void {
    if (this.animationFrameId !== null) {
      return;
    }

    this.animationFrameId = requestAnimationFrame(() => {
      this.processRenderQueue();
    });
  }

  private processRenderQueue(): void {
    this.animationFrameId = null;

    if (this.renderQueue.length === 0 || this.isProcessing) {
      return;
    }

    this.isProcessing = true;

    const queue = [...this.renderQueue];
    this.renderQueue = [];

    for (const item of queue) {
      try {
        this.processSingleItem(item);
      } catch (error) {
        console.error('处理渲染队列项失败:', error);
      }
    }

    this.isProcessing = false;

    if (this.renderQueue.length > 0) {
      this.scheduleRender();
    }
  }

  private processSingleItem(item: { type: string; data: unknown }): void {
    switch (item.type) {
      case 'path_start': {
        const { pathId, path } = item.data as { pathId: string; path: DrawPath };
        this.onPathStart?.(pathId, path);
        break;
      }
      case 'path_continue': {
        const { pathId, newPoints } = item.data as { pathId: string; newPoints: Point[] };
        this.onPathUpdate?.(pathId, newPoints);
        break;
      }
      case 'path_end': {
        const { pathId, path } = item.data as { pathId: string; path: DrawPath };
        this.onPathComplete?.(pathId, path);
        break;
      }
      case 'complete_draw': {
        const path = item.data as DrawPath;
        this.onPathComplete?.(path.id, path);
        break;
      }
      case 'clear_canvas': {
        this.onClearCanvas?.();
        break;
      }
    }
  }

  getActivePath(pathId: string): IncomingPath | undefined {
    return this.activePaths.get(pathId);
  }

  getAllActivePaths(): Map<string, IncomingPath> {
    return new Map(this.activePaths);
  }

  clearActivePaths(): void {
    this.activePaths.clear();
  }

  dispose(): void {
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
    this.activePaths.clear();
    this.renderQueue = [];
  }
}
