# Visualization Updates - Rainbow Colors & Dynamic Fading

## New Features

### 1. Rainbow Spectrum Color Coding
Points now use a full rainbow spectrum instead of simple blue-to-red gradient:
- **Blue** → **Cyan** → **Green** → **Yellow** → **Red**
- Maps to the selected color mode (time, dominant frequency, energy, or cluster)
- Provides better visual differentiation like in the reference "3D Timbre Space" image
- More vibrant and scientifically accurate representation

### 2. Dynamic Fade-In/Fade-Out Animation
Points now animate through three distinct phases during playback:

#### Phase 1: Fade In (1 second ahead)
- Points start **completely black** (invisible)
- As playback approaches, they **fade in** over 1 second
- Gradually reveal their rainbow colors
- Creates anticipation of what's coming

#### Phase 2: Active Traversal (at current time)
- Current frame is **2x brightness** with pulsing cyan sphere
- Just-passed frames remain at **full bright color** (1.5x intensity)
- Creates a bright "wave" effect at the playback position

#### Phase 3: Fade to Gray (2 seconds after)
- Traversed points gradually **fade to dark gray** over 2 seconds
- Mix between rainbow color and gray (RGB: 0.15, 0.15, 0.15)
- Eventually settle into subtle gray points
- Still visible but don't compete with active areas

## Visual Flow

```
Future (>1s ahead)    → Black (invisible)
Approaching (<1s)     → Fading in from black to full rainbow
Current frame         → 2x bright + pulsing sphere
Just passed (<2s ago) → Full brightness, fading toward gray
Past (>2s ago)        → Dark gray (0.15)
```

## Benefits

1. **Reduced Clutter**: Only relevant points are bright
2. **Clear Direction**: Easy to see what's coming and what's passed
3. **Smooth Animation**: Gradual transitions create fluid motion
4. **Better Context**: Gray trail shows path without overwhelming
5. **Spectral Accuracy**: Rainbow colors better represent acoustic properties

## Color Modes

All modes now use rainbow spectrum:
- **Time**: Shows temporal progression through rainbow
- **Dominant Frequency**: Low freq (blue) → High freq (red)
- **Energy**: Low energy (blue) → High energy (red)
- **Cluster**: Different clusters get different rainbow positions

## Technical Details

- Fade-in time: 1.0 seconds ahead
- Fade-out time: 2.0 seconds after traversal
- Current frame tolerance: 0.05 seconds (50ms)
- Gray value: RGB(0.15, 0.15, 0.15)
- Rainbow calculated in 4 segments for smooth gradients
