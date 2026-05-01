import base64
import io
from datetime import datetime
from flask import Flask, request, jsonify
from flask_cors import CORS
from PIL import Image

app = Flask(__name__)
CORS(app)

DEFAULT_THUMBNAIL_WIDTH = 200
DEFAULT_THUMBNAIL_HEIGHT = 150
MAX_IMAGE_SIZE = 10 * 1024 * 1024  # 10MB

def generate_thumbnail(image_data, width=None, height=None, maintain_aspect=True):
    width = width or DEFAULT_THUMBNAIL_WIDTH
    height = height or DEFAULT_THUMBNAIL_HEIGHT
    
    try:
        image = Image.open(io.BytesIO(image_data))
        original_width, original_height = image.size
        
        if maintain_aspect:
            aspect_ratio = original_width / original_height
            target_ratio = width / height
            
            if aspect_ratio > target_ratio:
                new_width = width
                new_height = int(width / aspect_ratio)
            else:
                new_height = height
                new_width = int(height * aspect_ratio)
        else:
            new_width = width
            new_height = height
        
        image = image.convert('RGB')
        thumbnail = image.resize((new_width, new_height), Image.Resampling.LANCZOS)
        
        buffer = io.BytesIO()
        thumbnail.save(buffer, format='JPEG', quality=85, optimize=True)
        buffer.seek(0)
        
        thumbnail_base64 = base64.b64encode(buffer.getvalue()).decode('utf-8')
        
        return {
            'success': True,
            'thumbnail': f'data:image/jpeg;base64,{thumbnail_base64}',
            'width': new_width,
            'height': new_height,
            'original_width': original_width,
            'original_height': original_height
        }
    except Exception as e:
        return {
            'success': False,
            'error': str(e)
        }

@app.route('/api/health', methods=['GET'])
def health():
    return jsonify({
        'status': 'ok',
        'timestamp': datetime.now().isoformat()
    })

@app.route('/api/thumbnail', methods=['POST'])
def create_thumbnail():
    try:
        data = request.get_json()
        
        if not data or 'image' not in data:
            return jsonify({
                'success': False,
                'error': '缺少 image 参数'
            }), 400
        
        image_data = data['image']
        
        if len(image_data) > MAX_IMAGE_SIZE:
            return jsonify({
                'success': False,
                'error': '图像数据过大'
            }), 400
        
        if image_data.startswith('data:image'):
            image_data = image_data.split(',', 1)[1]
        
        try:
            image_bytes = base64.b64decode(image_data)
        except Exception as e:
            return jsonify({
                'success': False,
                'error': f'base64 解码失败: {str(e)}'
            }), 400
        
        width = data.get('width')
        height = data.get('height')
        maintain_aspect = data.get('maintain_aspect', True)
        
        result = generate_thumbnail(
            image_bytes,
            width=width,
            height=height,
            maintain_aspect=maintain_aspect
        )
        
        if not result['success']:
            return jsonify(result), 400
        
        return jsonify(result)
        
    except Exception as e:
        return jsonify({
            'success': False,
            'error': f'服务器错误: {str(e)}'
        }), 500

@app.route('/api/thumbnail/batch', methods=['POST'])
def create_thumbnails_batch():
    try:
        data = request.get_json()
        
        if not data or 'images' not in data or not isinstance(data['images'], list):
            return jsonify({
                'success': False,
                'error': '缺少 images 数组参数'
            }), 400
        
        images = data['images']
        width = data.get('width')
        height = data.get('height')
        maintain_aspect = data.get('maintain_aspect', True)
        
        results = []
        for index, image_data in enumerate(images):
            try:
                if image_data.startswith('data:image'):
                    image_data = image_data.split(',', 1)[1]
                
                image_bytes = base64.b64decode(image_data)
                
                result = generate_thumbnail(
                    image_bytes,
                    width=width,
                    height=height,
                    maintain_aspect=maintain_aspect
                )
                result['index'] = index
                results.append(result)
            except Exception as e:
                results.append({
                    'success': False,
                    'error': str(e),
                    'index': index
                })
        
        return jsonify({
            'success': True,
            'results': results
        })
        
    except Exception as e:
        return jsonify({
            'success': False,
            'error': f'服务器错误: {str(e)}'
        }), 500

if __name__ == '__main__':
    import os
    from dotenv import load_dotenv
    
    load_dotenv()
    
    PORT = int(os.getenv('PORT', 3002))
    DEBUG = os.getenv('DEBUG', 'false').lower() == 'true'
    
    print(f'缩略图服务启动在 http://localhost:{PORT}')
    app.run(host='0.0.0.0', port=PORT, debug=DEBUG)
