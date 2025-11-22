const videoElement = document.getElementById('input_video');
const canvasElement = document.getElementById('output_canvas');
const canvasCtx = canvasElement.getContext('2d');
const statusText = document.getElementById('status');
const textBar = document.getElementById('text-bar');
const keys = document.querySelectorAll('.key');

// --- CONFIGURATION (TUNED) ---
const BLINK_THRESHOLD = 0.008; // How closed the eye must be
const SCAN_SPEED = 2000;       // 2 seconds per key

// *** NEW SETTING: DURATION CHECK ***
const REQUIRED_BLINK_DURATION = 500; // Eye must stay closed for 500ms (0.5s) to trigger click
const BLINK_COOLDOWN = 1000;         // Wait 1s before allowing next click

// STATE
let activeIndex = 0;
let scanTimer = null;
let blinkStartTime = 0; // To track how long eye is closed
let isEyeClosed = false;
let lastTriggerTime = 0; // To track cooldown

// --- 1. SCANNING ENGINE ---
function startScanning() {
    if (scanTimer) clearInterval(scanTimer);
    
    scanTimer = setInterval(() => {
        keys[activeIndex].classList.remove('active');
        activeIndex++;
        if (activeIndex >= keys.length) activeIndex = 0;
        keys[activeIndex].classList.add('active');
    }, SCAN_SPEED);
}

// --- 2. ACTION HANDLER ---
function triggerSelection() {
    const selectedKey = keys[activeIndex];
    
    // Visual Feedback
    selectedKey.classList.add('clicked');
    setTimeout(() => selectedKey.classList.remove('clicked'), 500);
    
    // Pause scanning briefly
    clearInterval(scanTimer);
    setTimeout(startScanning, 1500); 

    const content = selectedKey.innerText;

    if (content.includes('DEL')) {
        textBar.innerText = textBar.innerText.slice(0, -1);
    } else if (content.includes('SPACE')) {
        textBar.innerText += " ";
    } else if (content.includes('SPEAK')) {
        speak();
    } else if (content.includes('CLEAR')) {
        textBar.innerText = "";
    } else {
        textBar.innerText += content;
    }
}

// --- 3. TEXT TO SPEECH ---
function speak() {
    if (textBar.innerText.trim() === "") return;
    const msg = new SpeechSynthesisUtterance(textBar.innerText);
    window.speechSynthesis.speak(msg);
}

// --- 4. COMPUTER VISION LOGIC ---
function onResults(results) {
    canvasCtx.save();
    canvasCtx.clearRect(0, 0, canvasElement.width, canvasElement.height);
    canvasCtx.drawImage(results.image, 0, 0, canvasElement.width, canvasElement.height);
    
    if (results.multiFaceLandmarks && results.multiFaceLandmarks.length > 0) {
        const landmarks = results.multiFaceLandmarks[0];

        // Indices
        const leftTop = landmarks[159];
        const leftBottom = landmarks[145];
        const rightTop = landmarks[386];
        const rightBottom = landmarks[374];

        // Visuals
        drawLandmark(leftTop, '#00ff00'); 
        drawLandmark(leftBottom, '#00ff00');
        drawLandmark(rightTop, '#00ff00'); 
        drawLandmark(rightBottom, '#00ff00');

        // Distances
        const leftDistance = Math.abs(leftTop.y - leftBottom.y);
        const rightDistance = Math.abs(rightTop.y - rightBottom.y);

        // Check if closed
        const closed = leftDistance < BLINK_THRESHOLD || rightDistance < BLINK_THRESHOLD;

        if (closed) {
            if (!isEyeClosed) {
                // Eye just closed: Start the timer
                blinkStartTime = Date.now();
                isEyeClosed = true;
            } else {
                // Eye is STILL closed: Check duration
                const duration = Date.now() - blinkStartTime;
                const timeSinceLastTrigger = Date.now() - lastTriggerTime;
                
                // Update status to show "Charging..." effect
                statusText.innerText = `HOLDING... ${duration}ms`;
                statusText.style.color = "yellow";

                // If held long enough AND cooldown passed
                if (duration > REQUIRED_BLINK_DURATION && timeSinceLastTrigger > BLINK_COOLDOWN) {
                    console.log("LONG BLINK DETECTED!");
                    statusText.innerText = "CLICKED! 🟢";
                    statusText.style.color = "#00ff88";
                    
                    triggerSelection();
                    
                    lastTriggerTime = Date.now();
                    // Reset start time so it doesn't rapid-fire while holding
                    blinkStartTime = Date.now() + 10000; 
                }
            }
        } else {
            // Eye is open
            isEyeClosed = false;
            blinkStartTime = 0;
            const avgDist = (leftDistance + rightDistance) / 2;
            statusText.innerText = `Tracking... (Dist: ${avgDist.toFixed(3)})`;
            statusText.style.color = "#888";
        }
    } else {
        statusText.innerText = "No Face 🔴";
        statusText.style.color = "red";
    }
    canvasCtx.restore();
}

function drawLandmark(point, color) {
    canvasCtx.beginPath();
    canvasCtx.arc(point.x * canvasElement.width, point.y * canvasElement.height, 3, 0, 2 * Math.PI);
    canvasCtx.fillStyle = color;
    canvasCtx.fill();
}

// --- 5. INIT ---
const faceMesh = new FaceMesh({locateFile: (file) => {
  return `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`;
}});

faceMesh.setOptions({
  maxNumFaces: 1,
  refineLandmarks: true,
  minDetectionConfidence: 0.5,
  minTrackingConfidence: 0.5
});

faceMesh.onResults(onResults);

const camera = new Camera(videoElement, {
  onFrame: async () => {
    await faceMesh.send({image: videoElement});
  },
  width: 640,
  height: 480
});

camera.start();
startScanning();