from flask import Flask, request, jsonify, send_file
from flask_cors import CORS
import base64
import cv2
import numpy as np
import threading
import time
import os
from engage_track_video import EngageTrackVideoProcessor
from utils import generate_full_report
import json
from waitress import serve
import logging

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = Flask(__name__)
CORS(app)

# Global processor instance
processor = None
session_active = False
api_key = os.environ.get("ASSEMBLY_API_KEY")

@app.route('/api/start_session', methods=['POST'])
def start_session():
    global processor, session_active
    if session_active:
        return jsonify({"status": "error", "message": "Session already active"})
    
    try:
        processor = EngageTrackVideoProcessor(api_key)
        session_active = True
        logger.info("Session started successfully")
        return jsonify({"status": "success", "message": "Session started"})
    except Exception as e:
        logger.error(f"Error starting session: {str(e)}")
        return jsonify({"status": "error", "message": str(e)})

@app.route('/api/process_frame', methods=['POST'])
def process_frame():
    global processor, session_active
    if not session_active or processor is None:
        return jsonify({"status": "error", "message": "No active session"})
    
    try:
        data = request.get_json()
        if 'image' not in data:
            return jsonify({"status": "error", "message": "No image data provided"})
            
        image_data = data['image'].split(',')[1]
        nparr = np.frombuffer(base64.b64decode(image_data), np.uint8)
        frame = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        
        if frame is None:
            return jsonify({"status": "error", "message": "Failed to decode image"})
        
        # Process the frame
        result = processor.process_frame(frame)
        
        # Get activities and events
        activities = processor.get_activities()
        events = processor.get_new_events()
        
        return jsonify({
            "status": "success",
            "activities": activities,
            "events": events
        })
    except Exception as e:
        logger.error(f"Error processing frame: {str(e)}")
        return jsonify({"status": "error", "message": str(e)})

@app.route('/api/end_session', methods=['POST'])
def end_session():
    global processor, session_active
    if not session_active or processor is None:
        return jsonify({"status": "error", "message": "No active session"})
    
    try:
        processor.end_session()
        session_active = False
        
        # Generate report
        generate_full_report(processor.transcriptions, processor.events, "logs")
        
        logger.info("Session ended successfully")
        return jsonify({
            "status": "success", 
            "message": "Session ended",
            "report_path": "logs/engagement_report.pdf"
        })
    except Exception as e:
        logger.error(f"Error ending session: {str(e)}")
        return jsonify({"status": "error", "message": str(e)})

@app.route('/api/download_report', methods=['GET'])
def download_report():
    try:
        return send_file("logs/engagement_report.pdf", as_attachment=True)
    except Exception as e:
        logger.error(f"Error downloading report: {str(e)}")
        return jsonify({"status": "error", "message": str(e)})

@app.route('/api/status', methods=['GET'])
def get_status():
    global processor, session_active
    activities = ["N/A", "N/A", "N/A", "N/A"]
    if processor:
        activities = processor.get_activities()
    
    return jsonify({
        "session_active": session_active,
        "activities": activities
    })

if __name__ == "__main__":
    logger.info("Starting EngageTrack server on port 5000")
    serve(app, host='0.0.0.0', port=5000)