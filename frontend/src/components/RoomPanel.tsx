import React, { useState } from 'react';
import type { User } from '../types';

interface RoomPanelProps {
  isConnected: boolean;
  roomId: string | null;
  roomName: string | null;
  users: User[];
  userName: string | null;
  onJoinRoom: (roomId?: string, roomName?: string, userName?: string) => void;
  onLeaveRoom: () => void;
}

export const RoomPanel: React.FC<RoomPanelProps> = ({
  isConnected,
  roomId,
  roomName,
  users,
  userName,
  onJoinRoom,
  onLeaveRoom
}) => {
  const [inputRoomId, setInputRoomId] = useState('');
  const [inputRoomName, setInputRoomName] = useState('');
  const [inputUserName, setInputUserName] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  const handleCreateRoom = () => {
    onJoinRoom(undefined, inputRoomName || undefined, inputUserName || undefined);
    setInputRoomId('');
    setInputRoomName('');
    setInputUserName('');
  };

  const handleJoinRoom = () => {
    if (!inputRoomId.trim()) return;
    onJoinRoom(inputRoomId.trim(), undefined, inputUserName || undefined);
    setInputRoomId('');
    setInputRoomName('');
    setInputUserName('');
  };

  if (!isConnected) {
    return (
      <div className="room-panel">
        <div className="room-panel-header">
          <h3>协作房间</h3>
        </div>
        <div className="connection-status disconnected">
          <span className="status-dot"></span>
          连接中...
        </div>
      </div>
    );
  }

  if (!roomId) {
    return (
      <div className="room-panel">
        <div className="room-panel-header">
          <h3>协作房间</h3>
          <div className="connection-status connected">
            <span className="status-dot"></span>
            已连接
          </div>
        </div>

        <div className="room-form">
          <div className="form-group">
            <label>用户名</label>
            <input
              type="text"
              value={inputUserName}
              onChange={(e) => setInputUserName(e.target.value)}
              placeholder="输入你的昵称"
              maxLength={20}
            />
          </div>

          <div className="form-tabs">
            <button
              className={`tab-button ${!isCreating ? 'active' : ''}`}
              onClick={() => setIsCreating(false)}
            >
              加入房间
            </button>
            <button
              className={`tab-button ${isCreating ? 'active' : ''}`}
              onClick={() => setIsCreating(true)}
            >
              创建房间
            </button>
          </div>

          {!isCreating ? (
            <div className="form-group">
              <label>房间号</label>
              <input
                type="text"
                value={inputRoomId}
                onChange={(e) => setInputRoomId(e.target.value)}
                placeholder="输入房间号"
                maxLength={20}
              />
              <button
                className="join-button"
                onClick={handleJoinRoom}
                disabled={!inputRoomId.trim()}
              >
                加入
              </button>
            </div>
          ) : (
            <div className="form-group">
              <label>房间名称 (可选)</label>
              <input
                type="text"
                value={inputRoomName}
                onChange={(e) => setInputRoomName(e.target.value)}
                placeholder="给房间起个名字"
                maxLength={30}
              />
              <button className="create-button" onClick={handleCreateRoom}>
                创建房间
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="room-panel">
      <div className="room-panel-header">
        <h3>协作房间</h3>
        <div className="connection-status connected">
          <span className="status-dot"></span>
          已连接
        </div>
      </div>

      <div className="room-info">
        <div className="info-item">
          <span className="info-label">房间</span>
          <span className="info-value">{roomName || roomId}</span>
        </div>
        <div className="info-item">
          <span className="info-label">房间号</span>
          <span className="info-value code">{roomId}</span>
          <button
            className="copy-button"
            onClick={() => navigator.clipboard?.writeText(roomId)}
            title="复制房间号"
          >
            📋
          </button>
        </div>
        <div className="info-item">
          <span className="info-label">用户</span>
          <span className="info-value">{userName || '我'}</span>
        </div>
      </div>

      <div className="users-list">
        <h4>在线用户 ({users.length})</h4>
        <ul>
          {users.map(user => (
            <li key={user.id} className={user.name === userName ? 'current-user' : ''}>
              <span className="user-avatar">{user.name?.[0]?.toUpperCase() || '?'}</span>
              <span className="user-name">{user.name}</span>
              {user.name === userName && <span className="user-badge">(我)</span>}
            </li>
          ))}
        </ul>
      </div>

      <button className="leave-button" onClick={onLeaveRoom}>
        离开房间
      </button>
    </div>
  );
};
