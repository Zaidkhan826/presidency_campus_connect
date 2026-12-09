# Presidency University – Campus Connect 3D (DSA + AI/ML Competition Project)

A clean, modular 3D Campus Navigation & Shortest-Path Simulation built from scratch for MCA Data Structures & Algorithms demonstrations.

## Quick Start
1. Unzip the archive.
2. Double-click **`index.html`** in Chrome, Edge, or Firefox (internet is needed once to load Three.js from CDN).
3. No build step or backend server is required.

## Project Structure
- `index.html` – Visitor-friendly UI, DSA inspection panels, Welcome modal, 360° Tour modal, and Chatbot.
- `css/styles.css` – Clean responsive styling.
- `js/data.js` – Presidency University campus graph (50+ landmarks, 127 walkways, building footprints, named roads, FAQ knowledge base).
- `js/mapimg.js` – Embedded official campus guide map texture.
- `js/ml_predictor.js` – Activity 5 AI/ML Walking-Time Predictor (models non-linear impact of distance, crowd congestion, weather, pathway type, and rush hours).
- `js/graph.js` – Core DSA engine: Binary `MinHeap`, Weighted Adjacency List, `Dijkstra`, `A*`, K-Shortest Alternative Routes, and Turn-by-Turn Directions.
- `js/indoor_data.js` – Indoor DSA model: generated floor plans for every block, indoor graph (corridors, stairs, lift edges) and Dijkstra over it (stairs vs lift by time).
- `js/indoor.js` – Indoor 3D view: cutaway floors, U-shaped stairs, animated lift cabin with doors, guided walker, room signs and step-by-step directions.
- `js/scene3d.js` – Three.js 3D campus renderer (buildings, Main Gate, HR Canopy, animated Fountain, trees, crowd, 3D route ribbons, animated chevrons, Graph-Only Top View, and Live Beacon).
- `js/tracker.js` – Real-Time Location Tracking via Browser GPS + Indoor **Simulate Walk** demo mode.
- `js/chatbot.js` – Interactive Campus Assistant that answers campus questions and directly routes on the 3D map.
- `js/app.js` – Main controller syncing the 3D canvas, 2D interactive SVG guide map, and UI.

## Competition Demo Flow (5–6 Minutes)
1. **First-Time Visitor Experience:** Open `index.html` → Welcome modal appears → click **Main Auditorium** to immediately compute and visualize all 3 routes with exact distances and walking times.
2. **DSA Rigor:** Toggle **Graph-only top view**, switch between **Dijkstra** and **A*** to compare nodes visited, and expand **Weighted Adjacency List** & **Edge Table**.
3. **Dynamic Path Closure:** Check **Close-path mode** (or tick a checkbox in the Edge Table) to block a pathway and watch immediate rerouting.
4. **AI/ML Extension (Activity 5):** Switch **Optimize By → Fastest (AI Walk Time)**, raise Crowd Congestion to 75%, set Weather to **Rain / Wet**, and observe walking times recalculate across all routes.
5. **Real-Time Tracking & Chatbot:** Click **🚶 Simulate Walk** to show the pulsing blue live beacon auto-updating `From` and ETAs, then open **💬 Campus Assistant** and ask *"Take me to Library"* or *"Open 360 virtual tour"*.

## New: Indoor Navigation (stairs & lift)
1. Route to any block, then press **Enter <Block> – best way** (or the **🏢 Inside Block** button, or ask the chatbot: *"take me to D-305 by lift"*).
2. Pick **From** (Main Entrance or any room) and **To** (any class/room on any floor), then choose **Best / Stairs / Lift**.
3. **Follow** camera shows the walker using the corridor, the U-shaped staircase (step by step) or the lift (call button, cabin arrives, doors open/close, floor display, cabin rises to the floor).
4. Left panel shows indoor Dijkstra times for stairs vs lift. Lifts are modelled for blocks with 4+ floors (`INDOOR_CFG.LIFT_MIN_FLOORS`).

## Realistic Graphics Upgrade (outdoor campus)
- Linear-light rendering with sRGB output + **ACES filmic tone mapping**.
- Procedural photographic sky (clouds, sun glow, horizon haze) that also drives **image-based lighting** (real sky reflections on glass, water, metal).
- **PBR facades**: plaster grain, rain streaks, reflective glass (roughness/metalness/bump maps), window reveals, sills, AC units.
- Soft **contact-shadow (AO)** under every block, grain/mottling on lawns and soil, textured asphalt, concrete roofs.
- Organic noise-displaced tree canopies (4 lumps per tree) with leaf texture; articulated people with skin/hair/clothing variety.
- CSS lens vignette over the 3D view.

## v5 – Parking, Gardens, Wind, Day/Dusk/Night
- **Parking lots**: painted bays, aisle arrows, oil stains, kerbs; sculpted cars (glass, wheel arches, rims, head/tail lamps, clear-coat paint) and motorbikes parked bay-by-bay; translucent covered sheds over 2-wheeler lots; lot lamp posts.
- **Gardens**: ~30k real grass blades swaying in the wind (GPU), flower beds with mulch, fountain-ring planting. Football pitch lines stay clear.
- **Trees** sway and flutter in the wind.
- **Time of day**: ☀️ Day / 🌇 Dusk / 🌙 Night buttons (under the top-left buttons). Night = starry sky + moon, moonlit scene, lit windows, glowing street lamps with ground light pools, fountain light.
