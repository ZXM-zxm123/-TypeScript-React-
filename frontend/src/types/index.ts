export interface Point {
  x: number;
  y: number;
  pressure?: number;
}

export interface DrawPath {
  id: string;
  points: Point[];
  color: string;
  strokeWidth: number;
  type: 'pen' | 'eraser';
  userId?: string;
  timestamp?: number;
}

export interface User {
  id: string;
  name: string;
}

export interface Room {
  id: string;
  name: string;
  userCount: number;
  createdAt: number;
}

export interface DrawingHistory {
  id: string;
  thumbnail: string;
  fullImage: string;
  createdAt: number;
  roomId?: string;
}

export interface WebSocketMessage {
  type: 
    | 'join_room'
    | 'leave_room'
    | 'room_joined'
    | 'user_joined'
    | 'user_left'
    | 'draw'
    | 'canvas_cleared'
    | 'ping'
    | 'pong'
    | 'error';
  data?: unknown;
}

export interface DrawingTool {
  type: 'pen' | 'eraser';
  color: string;
  strokeWidth: number;
}

export interface CanvasConfig {
  width: number;
  height: number;
  backgroundColor: string;
}
