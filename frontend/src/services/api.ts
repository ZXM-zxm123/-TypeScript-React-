const NODE_API_BASE = '/api/node';
const PYTHON_API_BASE = '/api/python';

export interface ThumbnailResult {
  success: boolean;
  thumbnail?: string;
  width?: number;
  height?: number;
  original_width?: number;
  original_height?: number;
  error?: string;
}

export const nodeApi = {
  async getRooms() {
    const response = await fetch(`${NODE_API_BASE}/rooms`);
    return response.json();
  },

  async getRoom(roomId: string) {
    const response = await fetch(`${NODE_API_BASE}/rooms/${roomId}`);
    return response.json();
  }
};

export const pythonApi = {
  async generateThumbnail(
    imageData: string,
    width?: number,
    height?: number,
    maintainAspect = true
  ): Promise<ThumbnailResult> {
    try {
      const response = await fetch(`${PYTHON_API_BASE}/thumbnail`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          image: imageData,
          width,
          height,
          maintain_aspect: maintainAspect
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        return {
          success: false,
          error: error.error || '生成缩略图失败'
        };
      }

      return response.json();
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : '网络错误'
      };
    }
  },

  async generateThumbnailsBatch(
    images: string[],
    width?: number,
    height?: number,
    maintainAspect = true
  ) {
    try {
      const response = await fetch(`${PYTHON_API_BASE}/thumbnail/batch`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          images,
          width,
          height,
          maintain_aspect: maintainAspect
        }),
      });

      return response.json();
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : '网络错误'
      };
    }
  },

  async healthCheck() {
    try {
      const response = await fetch(`${PYTHON_API_BASE}/health`);
      return response.json();
    } catch {
      return { status: 'unavailable' };
    }
  }
};
