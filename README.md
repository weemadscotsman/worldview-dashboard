# WorldView — Global Intelligence Dashboard

Real-time global data visualization with ZERO API keys required for core functionality.

## Quick Start (No Signup Required)

```bash
cd "E:/god folder/worldview"
npm install
npm start
# Open http://localhost:3000 or open index.html directly
```

## What Works Without API Keys

### ✅ 100% Free Live Data Sources

| Feature | Source | Updates | Auth Required |
|---------|--------|---------|---------------|
| **Commercial Flights** | OpenSky Network | Every 15 seconds | ❌ NO (Using User/Pass) |
| **Military Assets** | ADSB-Pattern Filtering | Every 15 seconds | ❌ NO |
| **Earthquakes** | USGS | Every 60 seconds | ❌ NO |
| **Satellites** | CelesTrak TLE + SGP4 | Every 5 minutes | ❌ NO |
| **Wildfires** | NASA EONET | Every 5 minutes | ❌ NO |
| **Volcanoes** | Smithsonian GVP | Every 10 minutes | ❌ NO |
| **Air Quality** | OpenAQ | Every 5 minutes | ❌ NO |
| **Global Weather** | Open-Meteo | Every 10 minutes | ❌ NO |
| **CCTV Locations** | Austin OpenData | Every 10 minutes | ❌ NO |
| **Base Map** | Google Photorealistic 3D Tiles | Continuous | ✅ YES (API Key) |

## Data Sources Detail

### 1. OpenSky Network (Commercial & Military)
- **URL:** https://opensky-network.org/api/states/all
- **Data:** Live aircraft positions, callsigns, altitude, velocity. Military assets are identified via callsign pattern matching of real transponder data.

### 2. USGS Earthquakes
- **URL:** https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson
- **Data:** All earthquakes magnitude 2.5+ in last 24 hours.

### 3. Satellite Positions
- **Method:** Real-time SGP4 propagation using TLE data from CelesTrak.
- **Data:** 800+ active satellites including ISS, GPS, and communication arrays.

### 4. NASA EONET (Wildfires)
- **URL:** https://eonet.gsfc.nasa.gov/api/v3/events
- **Data:** Real-time thermal anomalies and open wildfire events.

### 5. Open-Meteo (Global Weather)
- **URL:** https://open-meteo.com/
- **Data:** Real-time temperature, wind speed, and weather conditions for major global hubs.

## What Requires API Keys (Optional Upgrades)

### Military Aircraft Upgrades
- **URL:** https://adsbexchange.com/api/
- **Cost:** ~$20-100/month
- **Provides:** Comprehensive military aircraft tracking (Mode-S) beyond basic callsign matching.

### Cesium Ion — Premium Terrain/Imagery
- **URL:** https://cesium.com/ion
- **Cost:** Free tier available (requires signup)
- **Provides:** High-res terrain, satellite imagery
- **Current:** Using OpenStreetMap (no signup needed)

### Real CCTV Feeds
- **Current:** Integrated Austin OpenData live screenshots.
- **Future:** Register for TxDOT/Caltrans for broader coverage.

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    BROWSER (Frontend)                       │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────┐  │
│  │  Cesium Globe │  │   WebSocket   │  │   UI Controls     │  │
│  │  (OSM Tiles)  │◄─┤   Client      │  │   (Toggle Layers) │  │
│  └──────────────┘  └──────┬───────┘  └──────────────────┘  │
└───────────────────────────┼─────────────────────────────────┘
                            │ WebSocket (ws://localhost:3000)
┌───────────────────────────┼─────────────────────────────────┐
│                    NODE.JS (Backend)                        │
│  ┌──────────────┐  ┌──────┴───────┐  ┌──────────────────┐  │
│  │  OpenSky API │  │  WebSocket    │  │   Data Stores     │  │
│  │  (No Key)    │──┤   Server      │──┤   (In-Memory)    │  │
│  └──────────────┘  └──────────────┘  └──────────────────┘  │
│  ┌──────────────┐  ┌──────────────┐                        │
│  │  USGS API    │  │  REST API    │                        │
│  │  (No Key)    │  │  (/api/*)    │                        │
│  └──────────────┘  └──────────────┘                        │
└─────────────────────────────────────────────────────────────┘
```

## API Endpoints

Once server is running:

| Endpoint | Description | Auth |
|----------|-------------|------|
| `GET /api/flights` | Live commercial aircraft | None |
| `GET /api/earthquakes` | 24h earthquake data | None |
| `GET /api/satellites` | Satellite positions | None |
| `GET /api/military` | Live military tracks (pattern matched) | None |
| `GET /api/cctv` | Static camera locations | None |
| `GET /api/all` | All data combined | None |
| `GET /health` | Server health check | None |
| `WS /` | WebSocket real-time updates | None |

## Troubleshooting

### "Cannot connect to server"
- Make sure backend is running: `npm start`
- Check port 3000 is not in use: `netstat -an | findstr 3000`

### "No data showing"
- Check browser console for WebSocket errors
- Verify backend logs show successful API fetches
- OpenSky can be slow — wait 10-15 seconds for first data

### "CORS errors"
- Backend has CORS enabled for all origins
- If issues persist, check firewall/antivirus blocking localhost

## Upgrading to Real Data

### Add Military Aircraft (ADS-B Exchange)
1. Sign up at https://adsbexchange.com/
2. Add API key to `.env`: `ADSBEXCHANGE_API_KEY=your_key`
3. Modify `server.js` `fetchMilitaryData()` to call real API

### Add Real CCTV Feeds
1. Find local DOT traffic camera API (e.g., TxDOT)
2. Register for API access
3. Add fetch logic to `updateCCTV()` in `server.js`

### Premium Satellite Data
1. Install `satellite-js`: `npm install satellite-js`
2. Fetch real TLEs from CelesTrak (already supported in code)
3. Use proper SGP4 propagation instead of simplified math

## License

MIT — Build your own global intelligence dashboard without restrictions.
