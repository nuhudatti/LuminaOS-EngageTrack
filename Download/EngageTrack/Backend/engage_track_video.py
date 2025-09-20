import cv2
import mediapipe as mp
import numpy as np
import time
from collections import deque
from config import (
    ATTENTION_YAW_THRESHOLD, PITCH_FOCUSED_MIN_ABS_THRESHOLD,
    HAND_RAISE_Y_THRESHOLD_FACTOR, HAND_MOVEMENT_WINDOW_FRAMES,
    HAND_MOVEMENT_STD_THRESHOLD, OUTPUT_DIR, AUDIO_SAMPLE_RATE, AUDIO_BLOCK_DURATION, VIDEO_FPS_TARGET
)
from utils import get_eye_aspect_ratio, get_mouth_aspect_ratio, get_head_pose, save_csv, generate_engagement_graphs, generate_full_report
from engagement_logic import EngagementLogic
import pyaudio
import websocket
import json
import threading
from urllib.parse import urlencode
from datetime import datetime
import os


class EngageTrackVideoProcessor:
    def __init__(self, api_key):
        self.running = True
        self.shutdown_event = threading.Event()
        self.logic = EngagementLogic(self.log_event_to_console)

        # MediaPipe
        self.mp_face_mesh = mp.solutions.face_mesh.FaceMesh(
            refine_landmarks=True,
            max_num_faces=1,
            min_detection_confidence=0.5,
            min_tracking_confidence=0.5
        )
        self.mp_hands = mp.solutions.hands.Hands(
            max_num_hands=2,
            min_detection_confidence=0.5,
            min_tracking_confidence=0.5
        )

        # State histories
        self.ear_history = deque(maxlen=50)
        self.mar_history = deque(maxlen=50)
        self.hand_y_positions = deque(maxlen=HAND_MOVEMENT_WINDOW_FRAMES)

        # Webcam
        self.cap = cv2.VideoCapture(0)
        if not self.cap.isOpened():
            print("❌ Could not open webcam.")
            self.running = False
            self.shutdown_event.set()

        # Storage
        self.last_transcription = ""
        self.transcriptions = []
        self.events = deque(maxlen=100)
        self.event_queue = deque()
        self.current_frame = None
        self.frame_lock = threading.Lock()
        self.activities = ["N/A", "N/A", "N/A", ""]

        # Audio setup
        self.api_key = api_key
        self.audio_params = {
            "sample_rate": AUDIO_SAMPLE_RATE,
            "format_turns": True,
        }
        self.api_endpoint = f"wss://streaming.assemblyai.com/v3/ws?{urlencode(self.audio_params)}"
        self.frames_per_buffer = 1600
        self.audio = None
        self.audio_stream = None
        self.ws_app = None
        self.audio_thread = None
        self.recorded_frames = []
        self.recording_lock = threading.Lock()

        # Threads
        self.video_thread = threading.Thread(target=self.video_loop, daemon=True)
        self.audio_thread = threading.Thread(target=self.audio_loop, daemon=True)
        self.transcription_thread = threading.Thread(target=self.transcription_loop, daemon=True)
        self.video_thread.start()
        self.audio_thread.start()
        self.transcription_thread.start()

    def log_event_to_console(self, event_type, description, timestamp):
        ts_str = time.strftime('%H:%M:%S', time.localtime(timestamp))
        speech_context = self.last_transcription
        log_message = f"[{ts_str}] {event_type}: {description}"
        if speech_context:
            log_message += f" (Context: \"{speech_context}\")"
        print(log_message)
        event = (ts_str, event_type, description, speech_context)
        self.events.append(event)
        with self.frame_lock:
            self.event_queue.append(event)

    def video_loop(self):
        while self.running and not self.shutdown_event.is_set():
            ret, frame = self.cap.read()
            if not ret:
                print("❌ Failed to grab frame.")
                continue

            processed = self.process_frame(frame)
            if processed is None:
                continue

            with self.frame_lock:
                self.current_frame = processed

            time.sleep(1 / VIDEO_FPS_TARGET)

    def audio_loop(self):
        try:
            self.audio = pyaudio.PyAudio()
            self.audio_stream = self.audio.open(
                input=True,
                frames_per_buffer=self.frames_per_buffer,
                channels=1,
                format=pyaudio.paInt16,
                rate=AUDIO_SAMPLE_RATE,
                input_device_index=None,
            )
            print(f"Microphone stream opened. Buffer size: {self.frames_per_buffer} samples")
            while self.running and not self.shutdown_event.is_set():
                try:
                    audio_data = self.audio_stream.read(self.frames_per_buffer, exception_on_overflow=False)
                    if len(audio_data) < self.frames_per_buffer * 2:
                        continue
                    with self.recording_lock:
                        self.recorded_frames.append(audio_data)
                    if self.ws_app and self.ws_app.sock and self.ws_app.sock.connected:
                        self.ws_app.send(audio_data, websocket.ABNF.OPCODE_BINARY)
                    time.sleep(0.1)
                except Exception as e:
                    print(f"Audio streaming error: {e}")
                    break
        except Exception as e:
            print(f"Audio Error: {e}")
            self.running = False
            self.shutdown_event.set()

    def transcription_loop(self):
        def on_open(ws):
            print("WebSocket opened for AssemblyAI.")

        def on_message(ws, message):
            try:
                data = json.loads(message)
                msg_type = data.get('type')
                if msg_type == "Turn":
                    transcript = data.get('transcript', '').strip()
                    formatted = data.get('turn_is_formatted', False)
                    if transcript and formatted:
                        ts_str = datetime.now().strftime("%H:%M:%S")
                        self.transcriptions.append((ts_str, transcript))
                        self.last_transcription = transcript
                        print(f"[{ts_str}] Speech: {transcript}")
                        with self.frame_lock:
                            self.activities[3] = transcript
                elif msg_type == "Termination":
                    print(f"Session terminated: {data}")
            except Exception as e:
                print(f"Message error: {e}")

        def on_error(ws, error):
            print(f"WebSocket Error: {error}")
            self.shutdown_event.set()

        def on_close(ws, code, msg):
            print(f"WebSocket Closed: {code}, {msg}")
            self.shutdown_event.set()

        try:
            self.ws_app = websocket.WebSocketApp(
                self.api_endpoint,
                header={"Authorization": self.api_key},
                on_open=on_open,
                on_message=on_message,
                on_error=on_error,
                on_close=on_close,
            )
            self.ws_app.run_forever()
        except Exception as e:
            print(f"WebSocket init error: {e}")
            self.running = False
            self.shutdown_event.set()

    def process_frame(self, frame):
        if frame is None:
            return None
        try:
            frame = cv2.flip(frame, 1)
            rgb_frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            h, w, _ = frame.shape

            face_results = self.mp_face_mesh.process(rgb_frame)
            hand_results = self.mp_hands.process(rgb_frame)

            attention_state = "N/A"
            fatigue_state = "N/A"
            hand_state = "N/A"

            # Face processing
            if face_results.multi_face_landmarks:
                lm = face_results.multi_face_landmarks[0].landmark
                coords = lambda idxs: [(int(lm[i].x * w), int(lm[i].y * h)) for i in idxs]

                left_eye_indices = [362, 385, 387, 263, 373, 380]
                right_eye_indices = [33, 160, 158, 133, 153, 144]
                mouth_indices = [61, 81, 13, 311, 402, 14]

                left_eye_coords = coords(left_eye_indices)
                right_eye_coords = coords(right_eye_indices)
                mouth_coords = coords(mouth_indices)

                ear = (get_eye_aspect_ratio(left_eye_coords) + get_eye_aspect_ratio(right_eye_coords)) / 2
                mar = get_mouth_aspect_ratio(mouth_coords)

                self.ear_history.append(ear)
                self.mar_history.append(mar)

                self.logic.detect_and_register_blink(ear)
                self.logic.detect_and_register_yawn(mar)

                pitch, yaw, roll = get_head_pose(lm, frame.shape)
                focused = (abs(yaw) <= ATTENTION_YAW_THRESHOLD) and (abs(pitch) >= PITCH_FOCUSED_MIN_ABS_THRESHOLD)

                attention_state = "Focused" if focused else "Distracted"
                self.logic.update_attention(focused, pitch, yaw)

                if self.logic._is_eye_closed or self.logic._is_mouth_open:
                    fatigue_state = "Potential Fatigue"
                elif self.logic.blink_cooldown_end_time > self.logic._now() or \
                     self.logic.yawn_cooldown_end_time > self.logic._now():
                    fatigue_state = "Fatigue Detected"
                else:
                    fatigue_state = "Normal"
            else:
                attention_state = "No Face Detected"
                fatigue_state = "N/A"
                self.logic.update_attention(False, 0, 0)
                self.ear_history.clear()
                self.mar_history.clear()
                self.hand_y_positions.clear()

            # Hand processing
            if hand_results.multi_hand_landmarks:
                for hand_landmarks in hand_results.multi_hand_landmarks:
                    wrist_y = hand_landmarks.landmark[0].y
                    if face_results.multi_face_landmarks:
                        lm = face_results.multi_face_landmarks[0].landmark
                        eye_y = (lm[33].y + lm[263].y) / 2
                    else:
                        eye_y = 0.5

                    if wrist_y < eye_y * HAND_RAISE_Y_THRESHOLD_FACTOR:
                        hand_state = "Hand Raised"
                    else:
                        hand_state = "Hand Detected"
            else:
                hand_state = "No Hand Detected"

            with self.frame_lock:
                self.activities[0] = attention_state
                self.activities[1] = fatigue_state
                self.activities[2] = hand_state

            return frame

        except Exception as e:
            print(f"Error processing frame: {e}")
            return frame

    def get_current_frame(self):
        with self.frame_lock:
            return self.current_frame

    def get_activities(self):
        with self.frame_lock:
            return self.activities[:]

    def get_new_events(self):
        with self.frame_lock:
            events = list(self.event_queue)
            self.event_queue.clear()
            return events

    def end_session(self):
        self.running = False
        self.shutdown_event.set()
        if self.ws_app and self.ws_app.sock and self.ws_app.sock.connected:
            try:
                self.ws_app.send(json.dumps({"type": "Terminate"}))
                time.sleep(0.5)
            except Exception as e:
                print(f"Terminate send error: {e}")
        if self.ws_app:
            self.ws_app.close()

        for thread in [self.video_thread, self.audio_thread, self.transcription_thread]:
            if thread.is_alive():
                thread.join(timeout=2.0)

        save_csv(os.path.join(OUTPUT_DIR, "transcription.csv"),
                 self.transcriptions, ["Timestamp", "Transcription"])
        save_csv(os.path.join(OUTPUT_DIR, "engagement_log.csv"),
                 self.events, ["Timestamp", "EventType", "Description", "SpeechContext"])

        generate_engagement_graphs(self.events)
        generate_full_report(self.transcriptions, self.events, OUTPUT_DIR)

    def release(self):
        self.running = False
        self.shutdown_event.set()
        if self.ws_app and self.ws_app.sock and self.ws_app.sock.connected:
            try:
                self.ws_app.send(json.dumps({"type": "Terminate"}))
                time.sleep(0.5)
            except Exception:
                pass
            self.ws_app.close()

        for thread in [self.video_thread, self.audio_thread, self.transcription_thread]:
            if thread.is_alive():
                thread.join(timeout=2.0)

        if self.audio_stream and self.audio_stream.is_active():
            self.audio_stream.stop_stream()
        if self.audio_stream:
            self.audio_stream.close()
        if self.audio:
            self.audio.terminate()

        if self.cap and self.cap.isOpened():
            self.cap.release()
            self.cap = None
        if hasattr(self, 'mp_face_mesh'):
            self.mp_face_mesh.close()
        if hasattr(self, 'mp_hands'):
            self.mp_hands.close()
