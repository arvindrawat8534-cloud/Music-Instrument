// Harmonium Synth Configuration
let audioCtx;
const activeOscillators = {};
const displayNotes = new Set();
const displayEl = document.getElementById('note-display');

// App state for Harmonium stops
const stops = {
    bass: true,     // Lower octave reed
    male: true,     // Base note reed
    tremolo: false  // LFO effect simulating bellows pulsing
};

// 3 Octaves (C3 to C6) = 37 keys total
const NUM_KEYS = 37;
const START_MIDI_NOTE = 48; // C3
const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

// Mapped keys for 3 octaves spanning the QWERTY keyboard visually logically
const QWERTY_MAP = [
    // Octave 1 (C3 to B3) -> User specifically requested maps
    'Tab', '1', 'q', '2', 'w', 'e', '3', 'r', '4', 't', '5', 'y',
    // Octave 2 (C4 to B4) -> Continued User mappings
    'u', '6', 'i', '7', 'o', 'p', '8', '[', '9', ']', '0', '\\',
    // Octave 3 (C5 to B5) -> Completing with leftover keys
    'a', '-', 's', '=', 'd', 'f', 'z', 'g', 'x', 'h', 'c', 'j',
    // C6
    'k'
];

// Generate the internal note data map dynamically
const notesDB = {};
const allKeysData = [];
let whiteKeyCount = 0;

for (let i = 0; i < NUM_KEYS; i++) {
    const midiNote = START_MIDI_NOTE + i;
    const noteConfigName = NOTE_NAMES[i % 12];
    const octave = Math.floor(midiNote / 12) - 1;
    const isBlack = noteConfigName.includes('#');
    const freq = 440 * Math.pow(2, (midiNote - 69) / 12);
    const keyChar = QWERTY_MAP[i] || '';
    const noteId = noteConfigName.replace('#', 's') + octave;
    
    // Assign horizontal position based on white key counts
    const whiteIndex = isBlack ? whiteKeyCount - 1 : whiteKeyCount;

    const data = {
        id: noteId,
        note: noteConfigName + octave,
        freq: freq,
        isBlack: isBlack,
        keyChar: keyChar,
        whiteIndex: whiteIndex
    };
    
    if (keyChar) {
        notesDB[keyChar.toLowerCase()] = data;
    }
    allKeysData.push(data);
    
    if (!isBlack) whiteKeyCount++;
}

// Generate the DOM visually
function renderKeyboard() {
    const keysContainer = document.getElementById('harmonium-keys');
    const WHITE_WIDTH = 44;
    const BLACK_WIDTH = 26;
    
    // Calculate total width based on number of white keys so the container scales automatically
    keysContainer.style.width = (whiteKeyCount * WHITE_WIDTH) + 'px';
    
    allKeysData.forEach(data => {
        const el = document.createElement('div');
        el.id = 'key-' + data.id;
        el.dataset.key = data.keyChar;
        el.className = `key ${data.isBlack ? 'black' : 'white'}`;
        
        // Positioning
        if (data.isBlack) {
            // Black keys map to the right of their base white key
            el.style.left = (data.whiteIndex * WHITE_WIDTH) + (WHITE_WIDTH - BLACK_WIDTH/2) + 'px';
        } else {
            // White keys are straightforward multiples
            el.style.left = (data.whiteIndex * WHITE_WIDTH) + 'px';
        }
        
        // Add hint
        const hint = document.createElement('div');
        hint.className = 'key-hint';
        hint.textContent = data.keyChar.toUpperCase();
        el.appendChild(hint);
        
        // Attach unified event listeners
        el.addEventListener('mousedown', () => playNote(data.keyChar));
        el.addEventListener('mouseup', () => stopNote(data.keyChar));
        el.addEventListener('mouseleave', () => stopNote(data.keyChar));
        el.addEventListener('touchstart', (e) => { e.preventDefault(); playNote(data.keyChar); }, {passive: false});
        el.addEventListener('touchend', (e) => { e.preventDefault(); stopNote(data.keyChar); }, {passive: false});
        
        keysContainer.appendChild(el);
    });
}
renderKeyboard();

// Initialize Audio
document.getElementById('start-btn').addEventListener('click', () => {
    document.getElementById('startup-overlay').style.opacity = '0';
    setTimeout(() => {
        document.getElementById('startup-overlay').style.display = 'none';
        
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        
        // Main mix and compressor for safety (polyphony handling)
        const compressor = audioCtx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-20, audioCtx.currentTime);
        compressor.knee.setValueAtTime(30, audioCtx.currentTime);
        compressor.ratio.setValueAtTime(15, audioCtx.currentTime);
        compressor.attack.setValueAtTime(0, audioCtx.currentTime);
        compressor.release.setValueAtTime(0.2, audioCtx.currentTime);
        
        // Master Volume
        audioCtx.masterGain = audioCtx.createGain();
        audioCtx.masterGain.gain.value = 0.8;
        
        compressor.connect(audioCtx.masterGain);
        audioCtx.masterGain.connect(audioCtx.destination);
        audioCtx.mainMix = compressor;
        
        // Tremolo LFO (Low Frequency Oscillator) that affects master gain slightly to mimic bellow breathing
        audioCtx.tremoloLfo = audioCtx.createOscillator();
        audioCtx.tremoloLfo.type = 'sine';
        audioCtx.tremoloLfo.frequency.value = 5; // 5Hz pulsing
        
        audioCtx.tremoloGain = audioCtx.createGain();
        audioCtx.tremoloGain.gain.value = 0; // Off by default
        
        audioCtx.tremoloLfo.connect(audioCtx.tremoloGain);
        audioCtx.tremoloGain.connect(audioCtx.masterGain.gain);
        audioCtx.tremoloLfo.start();
        
    }, 500);
});

// Setup stops UI interactivity
document.querySelectorAll('.stop').forEach(stopEl => {
    const knob = stopEl.querySelector('.pull-knob');
    if (!knob) return;
    
    knob.addEventListener('click', () => {
        const type = knob.id.replace('stop-', '');
        const isActive = !knob.classList.contains('active');
        
        if (isActive) {
            knob.classList.add('active');
        } else {
            knob.classList.remove('active');
        }
        
        // Update App State
        stops[type] = isActive;
        
        // If tremolo state changed, apply effect in real-time
        if (type === 'tremolo' && audioCtx && audioCtx.tremoloGain) {
            audioCtx.tremoloGain.gain.setTargetAtTime(isActive ? 0.3 : 0, audioCtx.currentTime, 0.1);
        }
    });
});

function playNote(keyChar) {
    if (!audioCtx) return;
    if (audioCtx.state === 'suspended') audioCtx.resume();
    
    const key = keyChar.toLowerCase();
    if (activeOscillators[key]) return; // Avoid double triggering

    const noteInfo = notesDB[key];
    if (!noteInfo) return;
    
    const freq = noteInfo.freq;
    const now = audioCtx.currentTime;
    
    // Create node graph per note
    const noteGain = audioCtx.createGain();
    const filter = audioCtx.createBiquadFilter();
    
    // Warm Free-Reed simulation (Bandpass + Lowpass mix usually works well or a very resonant Lowpass)
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(freq * 3.5 + 800, 4000), now); // Open up filter for higher notes
    filter.Q.setValueAtTime(2.5, now); // Add a little bite

    let oscMale = null;
    let oscBass = null;
    
    // Male Reed (Base Octave)
    if (stops.male) {
        oscMale = audioCtx.createOscillator();
        oscMale.type = 'sawtooth';
        oscMale.frequency.setValueAtTime(freq, now);
        oscMale.detune.setValueAtTime(3, now); // Slight detune for chorus
        oscMale.connect(filter);
        oscMale.start();
    }
    
    // Bass Reed (1 Octave Below)
    if (stops.bass) {
        oscBass = audioCtx.createOscillator();
        oscBass.type = 'square'; // Adding a square wave sub makes it very thick
        oscBass.frequency.setValueAtTime(freq / 2, now);
        oscBass.detune.setValueAtTime(-3, now);
        
        // Slight distinct filter for bass reed if needed, but going to same filter is usually fine
        const bassGain = audioCtx.createGain();
        bassGain.gain.value = 0.7; // Mix it slightly lower than male
        oscBass.connect(bassGain);
        bassGain.connect(filter);
        oscBass.start();
    }
    
    // If no stops are pulled, don't generate sound! (authentic)
    if (!stops.male && !stops.bass) {
        // Technically nothing plays. We'll still process the UI update.
    } else {
        // ADSR
        const attackTime = 0.08;
        const releaseTime = 0.3;
        
        noteGain.gain.setValueAtTime(0, now);
        noteGain.gain.linearRampToValueAtTime(0.5, now + attackTime);
        noteGain.gain.setTargetAtTime(0.4, now + attackTime, 0.1); // Sustain level
        
        filter.connect(noteGain);
        noteGain.connect(audioCtx.mainMix);

        activeOscillators[key] = { oscMale, oscBass, noteGain, releaseTime };
    }

    // UI Updates
    const keyEl = document.getElementById('key-' + noteInfo.id);
    if (keyEl) keyEl.classList.add('active');
    updateDisplay(noteInfo.note, true);
}

function stopNote(keyChar) {
    const key = keyChar.toLowerCase();
    if (!activeOscillators[key] && !notesDB[key]) return;

    // Handle audio stop if it was actually playing
    if (activeOscillators[key]) {
        const { oscMale, oscBass, noteGain, releaseTime } = activeOscillators[key];
        const now = audioCtx.currentTime;
        
        noteGain.gain.cancelScheduledValues(now);
        noteGain.gain.setValueAtTime(noteGain.gain.value, now);
        noteGain.gain.exponentialRampToValueAtTime(0.001, now + releaseTime);

        if (oscMale) oscMale.stop(now + releaseTime + 0.1);
        if (oscBass) oscBass.stop(now + releaseTime + 0.1);

        delete activeOscillators[key];
    }

    // UI Updates
    const noteInfo = notesDB[key];
    if (noteInfo) {
        const keyEl = document.getElementById('key-' + noteInfo.id);
        if (keyEl) keyEl.classList.remove('active');
        updateDisplay(noteInfo.note, false);
    }
}

function updateDisplay(note, isAdding) {
    if (isAdding) displayNotes.add(note);
    else displayNotes.delete(note);
    
    if (displayNotes.size === 0) {
        displayEl.textContent = '...';
        displayEl.style.textShadow = '0 0 20px rgba(255, 154, 158, 0.8)';
    } else {
        displayEl.textContent = Array.from(displayNotes).join(' - ');
        displayEl.style.textShadow = '0 0 30px rgba(166, 193, 238, 1)';
    }
}

document.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (e.key === 'Tab') e.preventDefault();
    if (notesDB[e.key.toLowerCase()]) playNote(e.key);
});

document.addEventListener('keyup', (e) => {
    if (e.key === 'Tab') e.preventDefault();
    if (notesDB[e.key.toLowerCase()]) stopNote(e.key);
});
