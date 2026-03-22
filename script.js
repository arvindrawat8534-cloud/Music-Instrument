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

let currentInstrument = 'harmonium';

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
        
        // Listen for instrument change
        const instrumentSelector = document.getElementById('instrument');
        if (instrumentSelector) {
            instrumentSelector.addEventListener('change', (e) => {
                currentInstrument = e.target.value;
                const stopsContainer = document.getElementById('stops-container');
                const instrumentBody = document.getElementById('instrument-body');
                const brandText = document.getElementById('brand-text');
                
                if (instrumentBody) {
                    instrumentBody.setAttribute('data-theme', currentInstrument);
                }
                
                const brandNames = {
                    'harmonium': 'PRO SERIES HARMONIUM · 3 OCTAVES',
                    'piano': 'GRAND STUDIO PIANO · 3 OCTAVES',
                    'casio': 'CASIO RETRO SYNTH · 3 OCTAVES',
                    'guitar': 'ACOUSTIC GUITAR · 3 OCTAVES',
                    'sitar': 'CLASSICAL SITAR · 3 OCTAVES',
                    'violin': 'ORCHESTRAL VIOLIN · 3 OCTAVES',
                    'tabla': 'TRADITIONAL TABLA · 3 OCTAVES'
                };
                
                if (brandText) {
                    brandText.textContent = brandNames[currentInstrument] || 'DIGITAL INSTRUMENT · 3 OCTAVES';
                }

                if (stopsContainer) {
                    if (currentInstrument === 'harmonium') {
                        stopsContainer.style.opacity = '1';
                        stopsContainer.style.display = 'flex';
                        stopsContainer.style.pointerEvents = 'auto';
                    } else {
                        stopsContainer.style.opacity = '0';
                        stopsContainer.style.display = 'none';
                        stopsContainer.style.pointerEvents = 'none';
                    }
                }
                
                // Update the UI info icon and text
                if (window.updateInstrumentInfo) {
                    window.updateInstrumentInfo(currentInstrument);
                }
            });
        }
        
        // Setup initial info
        if (window.updateInstrumentInfo) {
            window.updateInstrumentInfo(currentInstrument);
        }
    }, 500);
});

// Instrument Info Data
const instrumentDictionary = {
    'harmonium': {
        icon: '🪗',
        desc: 'Pump the bellows at the back with one hand to push air through the internal brass reeds, while playing the keyboard with your other hand.'
    },
    'piano': {
        icon: '🎹',
        desc: 'Press the keys to trigger felt-covered hammers that strike steel strings inside the piano body, producing resonant acoustic sounds.'
    },
    'casio': {
        icon: '🎛️',
        desc: 'Press the electronic keys to trigger digital synthesized sounds. The Casio retro synth uses oscillators to create its classic 80s tone.'
    },
    'guitar': {
        icon: '🎸',
        desc: 'Pluck or strum the strings with your fingers or a pick. Use the keyboard to play individual string notes simulating an acoustic resonance.'
    },
    'sitar': {
        icon: '🪕',
        desc: 'Pluck the strings with a wire plectrum (mizrab) while pressing and pulling the strings on curved frets to slide notes.'
    },
    'violin': {
        icon: '🎻',
        desc: 'Draw the horsehair bow smoothly across the strings to create continuous vibration, while pressing the strings against the fingerboard.'
    },
    'tabla': {
        icon: '🪘',
        desc: 'Strike the drums with your fingers and palms. Use the right smaller drum (Dayan) for treble tones and the left larger drum (Bayan) for bass tones.'
    }
};

window.updateInstrumentInfo = function(inst) {
    const data = instrumentDictionary[inst];
    if (!data) return;
    
    // Update Button
    const infoIcon = document.getElementById('info-icon');
    const infoName = document.getElementById('info-instrument-name');
    if (infoIcon) infoIcon.textContent = data.icon;
    if (infoName) infoName.textContent = inst;
    
    // Update Modal
    const modalIcon = document.getElementById('modal-icon');
    const modalTitle = document.getElementById('modal-title');
    const modalDesc = document.getElementById('modal-desc');
    
    if (modalIcon) modalIcon.textContent = data.icon;
    if (modalTitle) modalTitle.textContent = 'How to play ' + inst;
    if (modalDesc) modalDesc.textContent = data.desc;
};

// Instructions Overlay Logic
const instrOverlay = document.getElementById('instructions-overlay');
const openInstrBtn = document.getElementById('open-instructions-btn');
const closeInstrBtn = document.getElementById('close-instructions-btn');

if (openInstrBtn && closeInstrBtn && instrOverlay) {
    openInstrBtn.addEventListener('click', () => {
        instrOverlay.style.display = 'flex';
        setTimeout(() => { instrOverlay.style.opacity = '1'; }, 10);
    });
    
    closeInstrBtn.addEventListener('click', () => {
        instrOverlay.style.opacity = '0';
        setTimeout(() => { instrOverlay.style.display = 'none'; }, 300);
    });
}

// How-To-Play Modal Logic
const howToPlayOverlay = document.getElementById('how-to-play-overlay');
const infoBtn = document.getElementById('instrument-info-btn');
const closeHowToBtn = document.getElementById('close-how-to-play-btn');

if (howToPlayOverlay && infoBtn && closeHowToBtn) {
    infoBtn.addEventListener('click', () => {
        howToPlayOverlay.style.display = 'flex';
        setTimeout(() => { howToPlayOverlay.style.opacity = '1'; }, 10);
    });
    
    closeHowToBtn.addEventListener('click', () => {
        howToPlayOverlay.style.opacity = '0';
        setTimeout(() => { howToPlayOverlay.style.display = 'none'; }, 300);
    });
}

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
    
    let oscillators = [];
    let releaseTime = 0.3;

    if (currentInstrument === 'harmonium') {
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(Math.min(freq * 3.5 + 800, 4000), now);
        filter.Q.setValueAtTime(2.5, now);

        if (stops.male) {
            let oscMale = audioCtx.createOscillator();
            oscMale.type = 'sawtooth';
            oscMale.frequency.setValueAtTime(freq, now);
            oscMale.detune.setValueAtTime(3, now);
            oscMale.connect(filter);
            oscMale.start();
            oscillators.push(oscMale);
        }
        
        if (stops.bass) {
            let oscBass = audioCtx.createOscillator();
            oscBass.type = 'square';
            oscBass.frequency.setValueAtTime(freq / 2, now);
            oscBass.detune.setValueAtTime(-3, now);
            
            const bassGain = audioCtx.createGain();
            bassGain.gain.value = 0.7;
            oscBass.connect(bassGain);
            bassGain.connect(filter);
            oscBass.start();
            oscillators.push(oscBass);
        }
        
        if (!stops.male && !stops.bass) {
            // Nothing plays
        } else {
            const attackTime = 0.08;
            noteGain.gain.setValueAtTime(0, now);
            noteGain.gain.linearRampToValueAtTime(0.5, now + attackTime);
            noteGain.gain.setTargetAtTime(0.4, now + attackTime, 0.1);
            filter.connect(noteGain);
            noteGain.connect(audioCtx.mainMix);
        }
    } else if (currentInstrument === 'piano') {
        let osc1 = audioCtx.createOscillator();
        osc1.type = 'triangle';
        osc1.frequency.setValueAtTime(freq, now);
        osc1.connect(noteGain);
        osc1.start();
        oscillators.push(osc1);

        let osc2 = audioCtx.createOscillator();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(freq * 2, now);
        const osc2Gain = audioCtx.createGain();
        osc2Gain.gain.value = 0.2;
        osc2.connect(osc2Gain);
        osc2Gain.connect(noteGain);
        osc2.start();
        oscillators.push(osc2);

        releaseTime = 1.0;
        noteGain.gain.setValueAtTime(0, now);
        noteGain.gain.linearRampToValueAtTime(0.8, now + 0.02);
        noteGain.gain.exponentialRampToValueAtTime(0.001, now + releaseTime);
        noteGain.connect(audioCtx.mainMix);
    } else if (currentInstrument === 'casio') {
         let osc = audioCtx.createOscillator();
         osc.type = 'square';
         osc.frequency.setValueAtTime(freq, now);
         osc.connect(noteGain);
         osc.start();
         oscillators.push(osc);
         
         releaseTime = 0.2;
         noteGain.gain.setValueAtTime(0, now);
         noteGain.gain.linearRampToValueAtTime(0.3, now + 0.05);
         noteGain.gain.setTargetAtTime(0.3, now + 0.05, 0.1);
         noteGain.connect(audioCtx.mainMix);
    } else if (currentInstrument === 'guitar') {
         let osc = audioCtx.createOscillator();
         osc.type = 'triangle';
         osc.frequency.setValueAtTime(freq, now);
         
         filter.type = 'lowpass';
         filter.frequency.setValueAtTime(3000, now);
         filter.frequency.exponentialRampToValueAtTime(100, now + 1.5);
         
         osc.connect(filter);
         filter.connect(noteGain);
         osc.start();
         oscillators.push(osc);

         releaseTime = 1.5;
         noteGain.gain.setValueAtTime(0, now);
         noteGain.gain.linearRampToValueAtTime(0.6, now + 0.01);
         noteGain.gain.exponentialRampToValueAtTime(0.001, now + releaseTime);
         noteGain.connect(audioCtx.mainMix);
    } else if (currentInstrument === 'sitar') {
         let osc = audioCtx.createOscillator();
         osc.type = 'sawtooth';
         osc.frequency.setValueAtTime(freq, now);
         
         let oscDrn = audioCtx.createOscillator();
         oscDrn.type = 'triangle';
         oscDrn.frequency.setValueAtTime(freq * 1.5, now);
         const drnGain = audioCtx.createGain();
         drnGain.gain.value = 0.3;
         oscDrn.connect(drnGain);
         drnGain.connect(filter);
         oscDrn.start();
         oscillators.push(oscDrn);
         
         filter.type = 'bandpass';
         filter.frequency.setValueAtTime(freq * 4, now);
         filter.Q.value = 5;
         filter.frequency.exponentialRampToValueAtTime(freq, now + 2);
         
         osc.connect(filter);
         filter.connect(noteGain);
         osc.start();
         oscillators.push(osc);

         releaseTime = 2.0;
         noteGain.gain.setValueAtTime(0, now);
         noteGain.gain.linearRampToValueAtTime(0.4, now + 0.05);
         noteGain.gain.exponentialRampToValueAtTime(0.001, now + releaseTime);
         noteGain.connect(audioCtx.mainMix);
    } else if (currentInstrument === 'violin') {
         let osc = audioCtx.createOscillator();
         osc.type = 'sawtooth';
         osc.frequency.setValueAtTime(freq, now);
         
         let lfo = audioCtx.createOscillator();
         lfo.type = 'sine';
         lfo.frequency.value = 5;
         let lfoGain = audioCtx.createGain();
         lfoGain.gain.value = Math.min(15, freq * 0.02);
         lfo.connect(lfoGain);
         lfoGain.connect(osc.frequency);
         lfo.start();
         oscillators.push(lfo);
         
         filter.type = 'lowpass';
         filter.frequency.setValueAtTime(freq * 2.5, now);
         
         osc.connect(filter);
         filter.connect(noteGain);
         osc.start();
         oscillators.push(osc);

         releaseTime = 0.5;
         noteGain.gain.setValueAtTime(0, now);
         noteGain.gain.linearRampToValueAtTime(0.5, now + 0.2);
         noteGain.connect(audioCtx.mainMix);
    } else if (currentInstrument === 'tabla') {
         let osc = audioCtx.createOscillator();
         osc.type = 'sine';
         osc.frequency.setValueAtTime(freq, now);
         osc.frequency.exponentialRampToValueAtTime(freq * 0.5, now + 0.2);
         
         osc.connect(noteGain);
         osc.start();
         oscillators.push(osc);
         
         releaseTime = 0.3;
         noteGain.gain.setValueAtTime(0, now);
         noteGain.gain.linearRampToValueAtTime(0.8, now + 0.01);
         noteGain.gain.exponentialRampToValueAtTime(0.001, now + releaseTime);
         noteGain.connect(audioCtx.mainMix);
    }

    activeOscillators[key] = { oscillators, noteGain, releaseTime };

    // UI Updates
    const keyEl = document.getElementById('key-' + noteInfo.id);
    if (keyEl) keyEl.classList.add('active');
    updateDisplay(noteInfo.note, true);
}

function stopNote(keyChar) {
    const key = keyChar.toLowerCase();
    if (!activeOscillators[key] && !notesDB[key]) return;

    if (activeOscillators[key]) {
        const { oscillators, noteGain, releaseTime } = activeOscillators[key];
        const now = audioCtx.currentTime;
        
        noteGain.gain.cancelScheduledValues(now);
        noteGain.gain.setValueAtTime(noteGain.gain.value, now);
        
        if (currentInstrument === 'violin' || currentInstrument === 'harmonium' || currentInstrument === 'casio') {
             noteGain.gain.exponentialRampToValueAtTime(0.001, now + releaseTime);
             if (oscillators) {
                 oscillators.forEach(osc => {
                     if (osc && osc.stop) osc.stop(now + releaseTime + 0.1);
                 });
             }
        } else {
             noteGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1); // mild dampen
             if (oscillators) {
                 oscillators.forEach(osc => {
                     if (osc && osc.stop) osc.stop(now + 0.2);
                 });
             }
        }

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
