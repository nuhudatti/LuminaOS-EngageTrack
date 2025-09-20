// Professional EngageTrack Chrome Extension
class EngageTrackExtension {
    constructor() {
        this.isCapturing = false;
        this.isExpanded = false;
        this.video = null;
        this.canvas = null;
        this.ctx = null;
        this.processInterval = null;
        this.serverStatus = 'disconnected';
        this.activities = ["N/A", "N/A", "N/A", "N/A"];
        this.events = [];
        
        this.initUI();
        this.checkServerConnection();
    }

    initUI() {
        // Create and inject the UI
        this.uiElement = document.createElement('div');
        this.uiElement.id = 'engagetrack-extension';
        this.uiElement.innerHTML = `
            <div class="et-container ${this.isExpanded ? 'expanded' : 'collapsed'}">
                <div class="et-main-button" id="et-toggle-button">
                    <i class="fas fa-brain"></i>
                </div>
                
                <div class="et-expanded-content">
                    <div class="et-header">
                        <div class="et-logo">
                            <i class="fas fa-brain"></i>
                            <span>EngageTrack</span>
                        </div>
                        <div class="et-status">
                            <span class="et-status-indicator et-status-inactive"></span>
                            <span class="et-status-text">Not connected</span>
                        </div>
                    </div>
                    
                    <div class="et-metrics">
                        <div class="et-metric">
                            <div class="et-metric-label">Attention</div>
                            <div class="et-metric-value" id="et-attention-value">N/A</div>
                            <div class="et-metric-bar">
                                <div class="et-metric-fill" id="et-attention-bar" style="width: 0%"></div>
                            </div>
                        </div>
                        
                        <div class="et-metric">
                            <div class="et-metric-label">Focus</div>
                            <div class="et-metric-value" id="et-fatigue-value">N/A</div>
                            <div class="et-metric-bar">
                                <div class="et-metric-fill" id="et-fatigue-bar" style="width: 0%"></div>
                            </div>
                        </div>
                        
                        <div class="et-metric">
                            <div class="et-metric-label">Engagement</div>
                            <div class="et-metric-value" id="et-hand-value">N/A</div>
                            <div class="et-metric-bar">
                                <div class="et-metric-fill" id="et-hand-bar" style="width: 0%"></div>
                            </div>
                        </div>
                    </div>
                    
                    <div class="et-activity">
                        <div class="et-activity-title">Live Feedback</div>
                        <div class="et-activity-list" id="et-activity-list">
                            <div class="et-activity-item">
                                <i class="fas fa-info-circle"></i>
                                <span>Ready to start analysis</span>
                            </div>
                        </div>
                    </div>

                    <div class="et-controls">
                        <button class="et-btn et-btn-primary" id="et-start-btn">
                            <i class="fas fa-play"></i> Start Session
                        </button>
                        <button class="et-btn et-btn-danger" id="et-end-btn" style="display: none;">
                            <i class="fas fa-stop"></i> End Session
                        </button>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(this.uiElement);
        
        // Add Font Awesome if not already loaded
        if (!document.querySelector('#font-awesome-css')) {
            const faLink = document.createElement('link');
            faLink.id = 'font-awesome-css';
            faLink.rel = 'stylesheet';
            faLink.href = 'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css';
            document.head.appendChild(faLink);
        }
        
        // Add our styles
        this.injectStyles();
        
        // Set up event listeners
        this.setupEventListeners();
    }

    injectStyles() {
        const style = document.createElement('style');
        style.textContent = `
            #engagetrack-extension {
                position: fixed;
                bottom: 20px;
                right: 20px;
                z-index: 10000;
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, sans-serif;
            }
            
            .et-container {
                transition: all 0.3s ease;
                overflow: hidden;
            }
            
            .et-container.collapsed {
                width: 60px;
                height: 60px;
            }
            
            .et-container.expanded {
                width: 320px;
                height: auto;
                background: rgba(17, 24, 39, 0.95);
                backdrop-filter: blur(10px);
                border: 1px solid rgba(255, 255, 255, 0.1);
                border-radius: 16px;
                box-shadow: 0 10px 25px rgba(0, 0, 0, 0.2);
            }
            
            .et-main-button {
                width: 60px;
                height: 60px;
                border-radius: 50%;
                background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                color: white;
                display: flex;
                align-items: center;
                justify-content: center;
                cursor: pointer;
                box-shadow: 0 4px 15px rgba(0, 0, 0, 0.2);
                border: none;
                transition: all 0.3s ease;
                font-size: 24px;
            }
                
            .et-main-button:hover {
                transform: scale(1.1);
                box-shadow: 0 6px 20px rgba(0, 0, 0, 0.3);
            }
            
            .et-expanded-content {
                padding: 16px;
                opacity: 0;
                transition: opacity 0.3s ease;
            }
            
            .et-container.expanded .et-expanded-content {
                opacity: 1;
            }
            
            .et-header {
                display: flex;
                justify-content: space-between;
                align-items: center;
                margin-bottom: 16px;
            }
            
            .et-logo {
                display: flex;
                align-items: center;
                font-weight: 600;
                color: white;
            }
            
            .et-logo i {
                margin-right: 8px;
                color: #8b5cf6;
            }
            
            .et-status {
                display: flex;
                align-items: center;
                font-size: 12px;
                color: #9ca3af;
            }
            
            .et-status-indicator {
                width: 8px;
                height: 8px;
                border-radius: 50%;
                margin-right: 6px;
            }
            
            .et-status-inactive {
                background-color: #6b7280;
            }
            
            .et-status-active {
                background-color: #10b981;
                animation: pulse 2s infinite;
            }
            
            .et-status-error {
                background-color: #ef4444;
            }
            
            .et-status-processing {
                background-color: #f59e0b;
                animation: pulse 2s infinite;
            }
            
            .et-metrics {
                margin-bottom: 16px;
            }
            
            .et-metric {
                margin-bottom: 16px;
            }
            
            .et-metric:last-child {
                margin-bottom: 0;
            }
            
            .et-metric-label {
                font-size: 12px;
                color: #9ca3af;
                margin-bottom: 4px;
            }
            
            .et-metric-value {
                font-size: 18px;
                font-weight: 600;
                margin-bottom: 6px;
                color: white;
            }
            
            .et-metric-bar {
                height: 6px;
                background: rgba(255, 255, 255, 0.1);
                border-radius: 3px;
                overflow: hidden;
            }
            
            .et-metric-fill {
                height: 100%;
                border-radius: 3px;
                background: linear-gradient(90deg, #8b5cf6, #ec4899);
                transition: width 0.5s ease;
            }
            
            .et-activity {
                margin-bottom: 16px;
            }
            
            .et-activity-title {
                font-size: 14px;
                font-weight: 600;
                margin-bottom: 12px;
                color: white;
            }
            
            .et-activity-list {
                max-height: 120px;
                overflow-y: auto;
            }
            
            .et-activity-item {
                display: flex;
                align-items: center;
                padding: 8px 0;
                font-size: 12px;
                border-bottom: 1px solid rgba(255, 255, 255, 0.05);
                color: white;
            }
            
            .et-activity-item:last-child {
                border-bottom: none;
            }
            
            .et-activity-item i {
                margin-right: 8px;
                width: 16px;
                color: #8b5cf6;
            }
            
            .et-activity-time {
                margin-left: auto;
                color: #6b7280;
                font-size: 11px;
            }
            
            .et-controls {
                display: flex;
                gap: 8px;
            }
            
            .et-btn {
                padding: 10px 16px;
                border-radius: 8px;
                border: none;
                font-size: 14px;
                font-weight: 600;
                cursor: pointer;
                transition: all 0.2s ease;
                flex: 1;
            }
            
            .et-btn-primary {
                background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                color: white;
            }
            
            .et-btn-primary:hover {
                opacity: 0.9;
                transform: translateY(-2px);
            }
            
            .et-btn-danger {
                background: #ef4444;
                color: white;
            }
            
            .et-btn-danger:hover {
                background: #dc2626;
                transform: translateY(-2px);
            }
            
            @keyframes pulse {
                0% { opacity: 1; }
                50% { opacity: 0.5; }
                100% { opacity: 1; }
            }
            
            /* Scrollbar styling */
            .et-activity-list::-webkit-scrollbar {
                width: 4px;
            }
            
            .et-activity-list::-webkit-scrollbar-track {
                background: rgba(255, 255, 255, 0.05);
                border-radius: 2px;
            }
            
            .et-activity-list::-webkit-scrollbar-thumb {
                background: rgba(255, 255, 255, 0.2);
                border-radius: 2px;
            }
            
            .et-activity-list::-webkit-scrollbar-thumb:hover {
                background: rgba(255, 255, 255, 0.3);
            }
        `;
        document.head.appendChild(style);
    }

    setupEventListeners() {
        // Toggle button
        document.getElementById('et-toggle-button').addEventListener('click', (e) => {
            e.stopPropagation();
            this.toggleExpanded();
        });

        // Start button
        document.getElementById('et-start-btn').addEventListener('click', () => {
            this.startSession();
        });

        // End button
        document.getElementById('et-end-btn').addEventListener('click', () => {
            this.endSession();
        });

        // Close when clicking outside
        document.addEventListener('click', (e) => {
            if (!this.uiElement.contains(e.target) && this.isExpanded) {
                this.collapse();
            }
        });
    }

    toggleExpanded() {
        const container = document.querySelector('.et-container');
        if (this.isExpanded) {
            this.collapse();
        } else {
            this.expand();
        }
    }

    expand() {
        const container = document.querySelector('.et-container');
        container.classList.remove('collapsed');
        container.classList.add('expanded');
        this.isExpanded = true;
    }

    collapse() {
        const container = document.querySelector('.et-container');
        container.classList.remove('expanded');
        container.classList.add('collapsed');
        this.isExpanded = false;
    }

    async checkServerConnection() {
        try {
            const response = await fetch('http://localhost:5000/api/status');
            if (response.ok) {
                const data = await response.json();
                this.updateStatus('connected', 'Connected to server');
                this.updateMetrics(data.activities);
            } else {
                this.updateStatus('error', 'Server error');
            }
        } catch (error) {
            this.updateStatus('disconnected', 'Server not reachable');
        }
    }

    updateStatus(status, text) {
        const indicator = document.querySelector('.et-status-indicator');
        const statusText = document.querySelector('.et-status-text');
        
        // Remove all status classes
        indicator.classList.remove('et-status-inactive', 'et-status-active', 'et-status-error', 'et-status-processing');
        
        // Add the appropriate class
        if (status === 'connected') {
            indicator.classList.add('et-status-active');
        } else if (status === 'error') {
            indicator.classList.add('et-status-error');
        } else if (status === 'processing') {
            indicator.classList.add('et-status-processing');
        } else {
            indicator.classList.add('et-status-inactive');
        }
        
        statusText.textContent = text;
        this.serverStatus = status;
    }

    updateMetrics(activities) {
        if (!activities) return;
        
        this.activities = activities;
        
        // Update attention
        const attentionValue = document.getElementById('et-attention-value');
        const attentionBar = document.getElementById('et-attention-bar');
        attentionValue.textContent = activities[0];
        
        // Set attention bar based on status
        if (activities[0] === 'Focused') {
            attentionBar.style.width = '100%';
            attentionBar.style.background = 'linear-gradient(90deg, #10b981, #059669)';
        } else if (activities[0] === 'Distracted') {
            attentionBar.style.width = '30%';
            attentionBar.style.background = 'linear-gradient(90deg, #ef4444, #dc2626)';
        } else {
            attentionBar.style.width = '0%';
        }
        
        // Update fatigue
        const fatigueValue = document.getElementById('et-fatigue-value');
        const fatigueBar = document.getElementById('et-fatigue-bar');
        fatigueValue.textContent = activities[1];
        
        // Set fatigue bar based on status
        if (activities[1] === 'Fatigue Detected') {
            fatigueBar.style.width = '100%';
            fatigueBar.style.background = 'linear-gradient(90deg, #f59e0b, #d97706)';
        } else if (activities[1] === 'Potential Fatigue') {
            fatigueBar.style.width = '60%';
            fatigueBar.style.background = 'linear-gradient(90deg, #f59e0b, #d97706)';
        } else {
            fatigueBar.style.width = '0%';
        }
        
        // Update hand activity
        const handValue = document.getElementById('et-hand-value');
        const handBar = document.getElementById('et-hand-bar');
        handValue.textContent = activities[2];
        
        // Set hand bar based on status
        if (activities[2] === 'Hand Raised') {
            handBar.style.width = '100%';
            handBar.style.background = 'linear-gradient(90deg, #3b82f6, #2563eb)';
        } else if (activities[2] === 'Hand Detected') {
            handBar.style.width = '60%';
            handBar.style.background = 'linear-gradient(90deg, #3b82f6, #2563eb)';
        } else {
            handBar.style.width = '0%';
        }
    }

    async startSession() {
        if (this.serverStatus !== 'connected') {
            this.addActivity('Please ensure the Python server is running on localhost:5000', 'error');
            return;
        }

        try {
            this.updateStatus('processing', 'Starting session...');
            this.addActivity('Starting engagement tracking session', 'info');
            
            // Start session on server
            const response = await fetch('http://localhost:5000/api/start_session', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                }
            });
            
            const data = await response.json();
            
            if (data.status === 'success') {
                this.isCapturing = true;
                this.updateStatus('connected', 'Session active');
                
                // Update UI
                document.getElementById('et-start-btn').style.display = 'none';
                document.getElementById('et-end-btn').style.display = 'block';
                
                this.addActivity('Session started successfully', 'success');
                
                // Start screen capture
                this.startScreenCapture();
            } else {
                this.addActivity('Failed to start session: ' + data.message, 'error');
                this.updateStatus('error', 'Session start failed');
            }
        } catch (error) {
            console.error('Error starting session:', error);
            this.addActivity('Connection error: ' + error.message, 'error');
            this.updateStatus('error', 'Connection error');
        }
    }

    async startScreenCapture() {
        try {
            // Get screen stream
            const stream = await navigator.mediaDevices.getDisplayMedia({
                video: true,
                audio: true
            });
            
            // Create video element
            this.video = document.createElement('video');
            this.video.srcObject = stream;
            this.video.play();
            
            // Create canvas for processing
            this.canvas = document.createElement('canvas');
            this.ctx = this.canvas.getContext('2d');
            
            this.video.addEventListener('loadedmetadata', () => {
                this.canvas.width = this.video.videoWidth;
                this.canvas.height = this.video.videoHeight;
                this.processVideo();
            });
            
            this.addActivity('Screen capture started', 'success');
        } catch (error) {
            console.error('Error capturing screen:', error);
            this.addActivity('Screen capture failed: ' + error.message, 'error');
            this.updateStatus('error', 'Screen capture failed');
        }
    }

    async processVideo() {
        if (!this.isCapturing) return;
        
        try {
            // Draw video frame to canvas
            this.ctx.drawImage(this.video, 0, 0, this.canvas.width, this.canvas.height);
            
            // Convert to base64
            const imageData = this.canvas.toDataURL('image/jpeg', 0.8);
            
            // Send to server for processing
            const response = await fetch('http://localhost:5000/api/process_frame', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ image: imageData })
            });
            
            const data = await response.json();
            
            if (data.status === 'success') {
                // Update activities
                this.updateMetrics(data.activities);
                
                // Add new events to activity log
                if (data.events && data.events.length > 0) {
                    data.events.forEach(event => {
                        this.addActivity(`${event.event_type}: ${event.description}`, 
                                       event.event_type.toLowerCase());
                    });
                }
            }
        } catch (error) {
            console.error('Error processing video:', error);
        }
        
        // Continue processing
        if (this.isCapturing) {
            setTimeout(() => this.processVideo(), 100); // ~10 FPS
        }
    }

    addActivity(message, type = 'info') {
        const activityList = document.getElementById('et-activity-list');
        
        // Remove placeholder if it exists
        if (activityList.querySelector('.et-activity-item')?.textContent.includes('Ready to start')) {
            activityList.innerHTML = '';
        }
        
        const now = new Date();
        const time = now.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
        
        let icon = 'info-circle';
        let color = '#8b5cf6';
        
        if (type === 'attention') {
            icon = 'eye';
            color = '#10b981';
        } else if (type === 'fatigue') {
            icon = 'bed';
            color = '#f59e0b';
        } else if (type === 'hand') {
            icon = 'hand-paper';
            color = '#3b82f6';
        } else if (type === 'error') {
            icon = 'exclamation-triangle';
            color = '#ef4444';
        } else if (type === 'success') {
            icon = 'check-circle';
            color = '#10b981';
        }
        
        const activityItem = document.createElement('div');
        activityItem.className = 'et-activity-item';
        activityItem.innerHTML = `
            <i class="fas fa-${icon}" style="color: ${color};"></i>
            <span>${message}</span>
            <span class="et-activity-time">${time}</span>
        `;
        
        activityList.prepend(activityItem);
        
        // Limit to 5 items
        if (activityList.children.length > 5) {
            activityList.removeChild(activityList.lastChild);
        }
    }

    async endSession() {
        this.isCapturing = false;
        
        if (this.video && this.video.srcObject) {
            this.video.srcObject.getTracks().forEach(track => track.stop());
        }
        
        try {
            this.updateStatus('processing', 'Ending session...');
            this.addActivity('Ending session and generating report', 'info');
            
            // End session on server
            const response = await fetch('http://localhost:5000/api/end_session', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                }
            });
            
            const data = await response.json();
            
            if (data.status === 'success') {
                this.updateStatus('connected', 'Session ended');
                
                // Update UI
                document.getElementById('et-start-btn').style.display = 'block';
                document.getElementById('et-end-btn').style.display = 'none';
                
                this.addActivity('Session ended successfully', 'success');
                
                // Download report
                this.downloadReport();
            } else {
                this.addActivity('Failed to end session: ' + data.message, 'error');
            }
        } catch (error) {
            console.error('Error ending session:', error);
            this.addActivity('Error ending session: ' + error.message, 'error');
        }
    }

    async downloadReport() {
        try {
            this.addActivity('Downloading engagement report', 'info');
            
            const response = await fetch('http://localhost:5000/api/download_report');
            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.style.display = 'none';
            a.href = url;
            a.download = 'engagement_report.pdf';
            document.body.appendChild(a);
            a.click();
            window.URL.revokeObjectURL(url);
            document.body.removeChild(a);
            
            this.addActivity('Report downloaded successfully', 'success');
        } catch (error) {
            console.error('Error downloading report:', error);
            this.addActivity('Failed to download report: ' + error.message, 'error');
        }
    }
}

// Initialize the extension when the page loads
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        new EngageTrackExtension();
    });
} else {
    new EngageTrackExtension();
}