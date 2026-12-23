# 3D Visualization Animations

The 3D Frame Space now includes dynamic animations that respond to audio playback, similar to the reference visualizations provided.

## Animation Features

### 1. Animated Trail
- **Cyan glowing trail** that follows the current playback position through the 3D space
- Shows the last 30 frames with a gradient fade effect
- Visualizes the path the audio analysis takes through the feature space
- Updates in real-time as the audio plays

### 2. Pulsing Current Position Sphere
- **Bright cyan sphere** marking the exact current frame
- Pulses with a sine wave animation (8 Hz frequency)
- Scale varies between 0.7x and 1.3x for visual prominence
- Helps users track the playback position in 3D space

### 3. Expanding Ring Effect
- **Concentric rings** emanating from the current position
- Expands outward and fades away (1 second cycle)
- Creates a sonar-like pulse effect
- Adds visual interest and emphasizes the playback cursor

### 4. Dynamic Connecting Lines
- **Lines connecting nearby points** in feature space
- Connects current frame to up to 15 similar frames in the recent past
- Lines fade based on distance (within 1.5 unit radius)
- Shows relationships between acoustically similar moments
- Creates a web-like structure as the audio plays

### 5. Energy Wave Visualization
- **Wireframe octahedron** that scales with RMS energy
- Rotates continuously (2 rad/s)
- Tilt angle responds to dominant frequency
- Color: Magenta (#ff00ff)
- Opacity varies with energy level (0.3 to 0.7)
- Provides real-time energy feedback

## Technical Details

All animations use React Three Fiber's `useFrame` hook for 60fps updates:
- Trail updates create smooth path visualization
- Geometric primitives (spheres, tori, octahedra) for performance
- Transparent materials with vertex colors for visual effects
- All animations synchronized to playback time, not wall clock

## Visual Style

The animations follow the neon/cyberpunk aesthetic:
- Primary color: Cyan (#00ffff) for trails and position markers
- Accent color: Magenta (#ff00ff) for energy waves
- High transparency and glow effects
- Dark background (#0b0f14) for contrast

## Performance

All animations are GPU-accelerated via Three.js:
- Maintains 60fps on modern hardware
- Dynamic geometry updates are optimized
- No frame drops during playback
- Works alongside orbit controls for 3D navigation
