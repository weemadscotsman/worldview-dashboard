# WorldView - Traffic Data Integration Guide

Based on the GraphHopper Open Traffic Collection, here are the best data sources to enhance your WorldView app.

---

## 🎯 RECOMMENDED INTEGRATIONS (Easy Wins)

### 1. **UK National Highways (Official Replacement)**
**Replaces:** Your current WebTRIS HTTP endpoint  
**URL:** `https://api.trafficengland.com/` (or `https://webtris.nationalhighways.co.uk/api/v1.0/sites` via HTTPS)  
**Format:** JSON  
**Auth:** None  
**Data:** Live traffic speeds, incidents, roadworks  
**Why:** Fixes your HTTP mixed content issue

```javascript
// Updated fetchWebTRISData
async function fetchWebTRISData() {
    try {
        const res = await axios.get('https://webtris.nationalhighways.co.uk/api/v1.0/sites');
        if (res.data?.sites) {
            dataStore.webtris = res.data.sites
                .filter(s => s.Latitude && s.Longitude)
                .slice(0, 500)
                .map(s => ({ 
                    id: s.Id, 
                    name: s.Name,
                    lat: s.Latitude, 
                    lon: s.Longitude,
                    road: s.Road
                }));
        }
    } catch (e) {
        console.error('[WebTRIS Error]', e.message);
    }
}
```

---

### 2. **Germany Autobahn API** (High Value)
**URL:** `https://autobahn.api.bund.dev/`  
**Format:** JSON  
**Auth:** None  
**Data:** Roadworks, accidents, traffic jams, closures on German autobahns  
**Why:** Major European traffic hub, well-documented

```javascript
async function fetchGermanTraffic() {
    try {
        const roads = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9']; // Major autobahns
        let allIncidents = [];
        
        for (const road of roads) {
            const res = await axios.get(`https://autobahn.api.bund.dev/autobahn/${road}/warnings`);
            if (res.data?.warnings) {
                allIncidents = allIncidents.concat(res.data.warnings.map(w => ({
                    id: w.identifier,
                    title: w.title,
                    lat: w.coordinate?.lat || w.startLcPoint?.coordinate?.lat,
                    lon: w.coordinate?.lng || w.startLcPoint?.coordinate?.lng,
                    type: 'ROADWORKS',
                    road: road
                })));
            }
        }
        
        dataStore.germanTraffic = allIncidents.filter(i => i.lat && i.lon).slice(0, 200);
    } catch (e) {
        console.error('[German Traffic Error]', e.message);
    }
}
```

---

### 3. **Finland Digitraffic** (Reliable Nordic Data)
**URL:** `https://tie.digitraffic.fi/api/traffic-message/v1/messages`  
**Format:** JSON  
**Auth:** None  
**Data:** Traffic messages, road conditions, incidents  
**Why:** Very reliable API, English documentation

```javascript
async function fetchFinlandTraffic() {
    try {
        const res = await axios.get('https://tie.digitraffic.fi/api/traffic-message/v1/messages');
        if (res.data?.features) {
            dataStore.finlandTraffic = res.data.features
                .filter(f => f.geometry?.coordinates)
                .map(f => ({
                    id: f.properties.id,
                    type: f.properties.type,
                    lat: f.geometry.coordinates[1],
                    lon: f.geometry.coordinates[0],
                    severity: f.properties.severity
                }));
        }
    } catch (e) {
        console.error('[Finland Traffic Error]', e.message);
    }
}
```

---

### 4. **TFL Unified API** (Enhance Existing CCTV)
**URL:** `https://api.tfl.gov.uk/`  
**Format:** JSON  
**Auth:** None (free tier)  
**Data:** You already use this for CCTV, but can add:
- Road disruptions
- Accident stats
- Traffic flow

```javascript
async function fetchTFLDisruptions() {
    try {
        const res = await axios.get('https://api.tfl.gov.uk/Road/All/Disruption');
        if (Array.isArray(res.data)) {
            dataStore.londonDisruptions = res.data
                .filter(d => d.coordinates?.lat && d.coordinates?.lon)
                .map(d => ({
                    id: d.id,
                    type: d.category,
                    severity: d.severity,
                    lat: d.coordinates.lat,
                    lon: d.coordinates.lon,
                    description: d.description
                }));
        }
    } catch (e) {
        console.error('[TFL Disruptions Error]', e.message);
    }
}
```

---

### 5. **Catalonia Traffic** (Simple XML)
**URL:** `http://www.gencat.cat/transit/opendata/incidenciesGML.xml`  
**Format:** XML  
**Auth:** None  
**Data:** Traffic incidents in Catalonia, Spain  
**Why:** Simple format, good for XML parsing practice

```javascript
async function fetchCataloniaTraffic() {
    try {
        const res = await axios.get('http://www.gencat.cat/transit/opendata/incidenciesGML.xml');
        const parser = new xml2js.Parser();
        const result = await parser.parseStringPromise(res.data);
        
        // Parse according to actual XML structure
        // This is a template - inspect actual XML structure
        const incidents = result?.incidencies?.incidencia || [];
        dataStore.cataloniaTraffic = incidents
            .filter(i => i.coordenades)
            .map(i => ({
                id: i.id?.[0],
                type: i.tipus?.[0],
                lat: parseFloat(i.coordenades?.[0]?.lat),
                lon: parseFloat(i.coordenades?.[0]?.lon)
            }))
            .filter(i => !isNaN(i.lat) && !isNaN(i.lon));
    } catch (e) {
        console.error('[Catalonia Traffic Error]', e.message);
    }
}
```

---

## 🔧 UPDATED server.js WITH NEW SOURCES

```javascript
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const axios = require('axios');
const WebSocket = require('ws');
const http = require('http');
const xml2js = require('xml2js');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));

const dataStore = {
    flights: [], military: [], transit: [], satellites: [],
    earthquakes: [], wildfires: [], airquality: [], volcanoes: [],
    weather: [], cctv: [], radio: [], traffic: [], webtris: [],
    // NEW TRAFFIC SOURCES
    germanTraffic: [],
    finlandTraffic: [],
    londonDisruptions: [],
    cataloniaTraffic: []
};

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

function broadcast() {
    const msg = JSON.stringify({ type: 'update', data: dataStore });
    wss.clients.forEach(c => { 
        if (c.readyState === WebSocket.OPEN) c.send(msg); 
    });
}

async function runSequence() {
    console.log("[SYSTEM] Gathering Intel...");
    const tasks = [
        fetchADSBFIData, 
        fetchCelesTrakData, 
        fetchTransitData, 
        fetchEarthquakes, 
        fetchNASAEvents, 
        fetchVolcanoData, 
        fetchAirQualityData, 
        fetchRadioData, 
        fetchWeatherData, 
        fetchCCTVData, 
        fetchTrafficIncidents, 
        fetchWebTRISData,
        // NEW TRAFFIC TASKS
        fetchGermanTraffic,
        fetchFinlandTraffic,
        fetchTFLDisruptions
    ];
    
    for (const task of tasks) {
        try { 
            await task(); 
            broadcast(); 
        } catch (e) { 
            console.error(`[ERROR] ${task.name}: ${e.message}`); 
        }
        await sleep(1200);
    }
}

// ========== EXISTING FUNCTIONS ==========

async function fetchADSBFIData() {
    try {
        const res = await axios.get('https://opendata.adsb.fi/v2/all');
        if (res.data?.aircraft) {
            const all = res.data.aircraft.filter(a => a.lat && a.lon).map(a => ({
                id: a.hex, 
                callsign: a.flight?.trim() || 'UNK', 
                type: a.t || 'UNK', 
                alt: a.alt_baro || 0, 
                velocity: a.gs || 0, 
                heading: a.track || 0, 
                lat: a.lat, 
                lon: a.lon
            }));
            dataStore.flights = all.slice(0, 500);
            dataStore.military = all.filter(a => 
                ['RCH','GHOST','RAVEN'].some(p => a.callsign.startsWith(p))
            ).slice(0, 50);
        }
    } catch (e) { 
        console.error('[ADS-B Error]', e.message); 
    }
}

async function fetchTransitData() {
    try {
        const res = await axios.get('https://api-v3.mbta.com/vehicles');
        if (res.data?.data) {
            dataStore.transit = res.data.data.map(v => ({
                id: v.id, 
                lat: v.attributes.latitude, 
                lon: v.attributes.longitude, 
                status: v.attributes.current_status
            })).filter(v => v.lat && v.lon);
        }
    } catch (e) { 
        console.error('[Transit Error]', e.message); 
    }
}

async function fetchCelesTrakData() {
    try {
        const res = await axios.get('https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=json');
        if (Array.isArray(res.data)) {
            dataStore.satellites = res.data.slice(0, 300).map(s => ({ 
                id: s.NORAD_CAT_ID, 
                name: s.OBJECT_NAME, 
                lat: 0, 
                lon: 0 
            }));
        }
    } catch (e) { 
        console.error('[Satellite Error]', e.message); 
    }
}

async function fetchEarthquakes() {
    try {
        const res = await axios.get('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson');
        if (res.data?.features) {
            dataStore.earthquakes = res.data.features.map(f => ({ 
                id: f.id, 
                mag: f.properties.mag, 
                lat: f.geometry.coordinates[1], 
                lon: f.geometry.coordinates[0] 
            }));
        }
    } catch (e) { 
        console.error('[Earthquake Error]', e.message); 
    }
}

async function fetchNASAEvents() {
    try {
        const res = await axios.get('https://eonet.gsfc.nasa.gov/api/v3/events?status=open');
        if (res.data?.events) {
            dataStore.wildfires = res.data.events.map(e => ({ 
                id: e.id, 
                type: e.categories[0].title, 
                lat: e.geometry[0].coordinates[1], 
                lon: e.geometry[0].coordinates[0] 
            }));
        }
    } catch (e) { 
        console.error('[NASA Events Error]', e.message); 
    }
}

async function fetchVolcanoData() {
    try {
        const res = await axios.get('https://raw.githubusercontent.com/OTI-G/volcano-data/master/active-volcanoes.json');
        if (Array.isArray(res.data)) {
            dataStore.volcanoes = res.data.map(v => ({ 
                id: v.number, 
                name: v.name, 
                lat: v.lat, 
                lon: v.lon 
            }));
        }
    } catch (e) { 
        console.error('[Volcano Error]', e.message); 
    }
}

async function fetchAirQualityData() {
    try {
        const res = await axios.get('https://api.openaq.org/v2/latest?limit=100');
        if (res.data?.results) {
            dataStore.airquality = res.data.results.map(r => ({ 
                id: r.location, 
                lat: r.coordinates.latitude, 
                lon: r.coordinates.longitude, 
                val: r.measurements[0].value 
            }));
        }
    } catch (e) { 
        console.error('[Air Quality Error]', e.message); 
    }
}

async function fetchRadioData() {
    try {
        const res = await axios.get('https://at1.api.radio-browser.info/json/stations/topclick/100');
        if (Array.isArray(res.data)) {
            dataStore.radio = res.data.map(s => ({ 
                id: s.stationuuid, 
                name: s.name, 
                lat: s.geo_lat, 
                lon: s.geo_long, 
                url: s.url_resolved 
            }));
        }
    } catch (e) { 
        console.error('[Radio Error]', e.message); 
    }
}

async function fetchWeatherData() {
    try {
        const res = await axios.get('https://aviationweather.gov/api/data/metar?format=json&hours=1');
        if (Array.isArray(res.data)) {
            dataStore.weather = res.data.slice(0, 500).map(w => ({ 
                id: w.icaoId, 
                lat: w.lat, 
                lon: w.lon, 
                temp: w.temp 
            }));
        }
    } catch (e) { 
        console.error('[Weather Error]', e.message); 
    }
}

async function fetchCCTVData() {
    try {
        const tfl = await axios.get('https://api.tfl.gov.uk/Place/Type/JamCam');
        if (Array.isArray(tfl.data)) {
            dataStore.cctv = tfl.data.map(c => ({ 
                id: c.id, 
                lat: c.lat, 
                lon: c.lon, 
                image: c.additionalProperties.find(p => p.key === 'imageUrl')?.value 
            })).filter(c => c.image);
        }
    } catch (e) { 
        console.error('[CCTV Error]', e.message); 
    }
}

async function fetchTrafficIncidents() {
    try {
        const nyc = await axios.get('https://data.cityofnewyork.us/resource/i4gi-tjb9.json?$limit=100');
        if (Array.isArray(nyc.data)) {
            dataStore.traffic = nyc.data.map(t => {
                const pt = t.link_points?.split(' ')[0]?.split(',');
                return pt ? { 
                    id: t.id, 
                    lat: Number(pt[0]), 
                    lon: Number(pt[1]), 
                    type: 'TRAFFIC' 
                } : null;
            }).filter(Boolean);
        }
    } catch (e) { 
        console.error('[NYC Traffic Error]', e.message); 
    }
}

async function fetchWebTRISData() {
    try {
        // FIXED: Using HTTPS instead of HTTP
        const res = await axios.get('https://webtris.nationalhighways.co.uk/api/v1.0/sites');
        if (res.data?.sites) {
            dataStore.webtris = res.data.sites.slice(0, 500).map(s => ({ 
                id: s.Id, 
                lat: s.Latitude, 
                lon: s.Longitude 
            }));
        }
    } catch (e) { 
        console.error('[WebTRIS Error]', e.message); 
    }
}

// ========== NEW TRAFFIC FUNCTIONS ==========

async function fetchGermanTraffic() {
    try {
        const autobahns = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9'];
        let allWarnings = [];
        
        for (const autobahn of autobahns) {
            try {
                const res = await axios.get(
                    `https://autobahn.api.bund.dev/autobahn/${autobahn}/warnings`,
                    { timeout: 5000 }
                );
                if (res.data?.warnings) {
                    allWarnings = allWarnings.concat(
                        res.data.warnings.map(w => ({
                            id: w.identifier || `${autobahn}-${Date.now()}`,
                            title: w.title || 'Traffic Warning',
                            description: w.description?.[0],
                            lat: w.coordinate?.lat,
                            lon: w.coordinate?.lng,
                            type: 'WARNING',
                            road: autobahn
                        }))
                    );
                }
            } catch (innerErr) {
                console.error(`[German Traffic] ${autobahn} failed:`, innerErr.message);
            }
        }
        
        dataStore.germanTraffic = allWarnings
            .filter(w => w.lat && w.lon)
            .slice(0, 100);
            
        console.log(`[German Traffic] Fetched ${dataStore.germanTraffic.length} warnings`);
    } catch (e) { 
        console.error('[German Traffic Error]', e.message); 
    }
}

async function fetchFinlandTraffic() {
    try {
        const res = await axios.get(
            'https://tie.digitraffic.fi/api/traffic-message/v1/messages?inactive=false',
            { timeout: 5000 }
        );
        
        if (res.data?.features) {
            dataStore.finlandTraffic = res.data.features
                .filter(f => f.geometry?.coordinates && f.geometry.coordinates.length >= 2)
                .map(f => ({
                    id: f.properties.id,
                    type: f.properties.type || 'TRAFFIC',
                    title: f.properties.title,
                    lat: f.geometry.coordinates[1],
                    lon: f.geometry.coordinates[0],
                    severity: f.properties.severity || 'UNKNOWN'
                }));
        }
        console.log(`[Finland Traffic] Fetched ${dataStore.finlandTraffic.length} messages`);
    } catch (e) { 
        console.error('[Finland Traffic Error]', e.message); 
    }
}

async function fetchTFLDisruptions() {
    try {
        const res = await axios.get(
            'https://api.tfl.gov.uk/Road/All/Disruption',
            { timeout: 5000 }
        );
        
        if (Array.isArray(res.data)) {
            dataStore.londonDisruptions = res.data
                .filter(d => d.coordinate?.lat && d.coordinate?.lon)
                .map(d => ({
                    id: d.id,
                    type: d.category || 'DISRUPTION',
                    severity: d.severity || 'Unknown',
                    lat: d.coordinate.lat,
                    lon: d.coordinate.lon,
                    description: d.description || d.subCategory || 'Road disruption'
                }));
        }
        console.log(`[TFL Disruptions] Fetched ${dataStore.londonDisruptions.length} disruptions`);
    } catch (e) { 
        console.error('[TFL Disruptions Error]', e.message); 
    }
}

// ========== WEBSOCKET & SERVER ==========

wss.on('connection', (ws) => {
    console.log('[WS] Client connected');
    ws.send(JSON.stringify({ type: 'init', data: dataStore }));
});

// Health check endpoint
app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        uptime: process.uptime(),
        timestamp: new Date().toISOString(),
        feeds: Object.entries(dataStore).map(([name, data]) => ({
            name,
            count: data.length
        }))
    });
});

app.get('/api/config', (req, res) => res.json({ 
    cesiumToken: process.env.CESIUM_ION_TOKEN, 
    googleMapsKey: process.env.GOOGLE_MAPS_API_KEY 
}));

// Start data collection loop
(async () => { 
    while(true) { 
        await runSequence(); 
        await sleep(10000); 
    } 
})();

server.listen(3000, () => console.log(`[SYSTEM] Core Online: Port 3000`));
```

---

## 🎨 UPDATED index.html - Add New Layers

Add these to your `layers` array in the JavaScript:

```javascript
const layers = [
    { id: 'satellites', label: 'COMSAT_NET', max: 800 }, 
    { id: 'flights', label: 'AERIAL_SIGS', max: 1000 },
    { id: 'military', label: 'TACTICAL', max: 50 }, 
    { id: 'transit', label: 'TRANSIT_NET', max: 500 },
    { id: 'earthquakes', label: 'SEISMIC', max: 200 }, 
    { id: 'wildfires', label: 'NASA_EVENTS', max: 500 },
    { id: 'volcanoes', label: 'GEOTHERMAL', max: 50 }, 
    { id: 'airquality', label: 'POLLUTION', max: 500 },
    { id: 'weather', label: 'METEO', max: 5000 }, 
    { id: 'cctv', label: 'OPTICAL_GRID', max: 2000 },
    { id: 'radio', label: 'RADIO_NODES', max: 200 }, 
    { id: 'traffic', label: 'TRAFFIC_INC', max: 1000 },
    { id: 'webtris', label: 'UK_TRAFFIC', max: 500 },
    // NEW TRAFFIC LAYERS
    { id: 'germanTraffic', label: 'DE_AUTOBAHN', max: 100, color: '#FFD700' },
    { id: 'finlandTraffic', label: 'FI_TRAFFIC', max: 100, color: '#00CED1' },
    { id: 'londonDisruptions', label: 'LONDON_DISR', max: 100, color: '#FF4500' }
];
```

Add these colors to `getColor()`:

```javascript
function getColor(k) {
    const c = { 
        satellites: Cesium.Color.CYAN, 
        flights: Cesium.Color.WHITE, 
        military: Cesium.Color.RED, 
        transit: Cesium.Color.GREEN, 
        earthquakes: Cesium.Color.ORANGE, 
        wildfires: Cesium.Color.YELLOW, 
        volcanoes: Cesium.Color.RED, 
        airquality: Cesium.Color.LIME, 
        weather: Cesium.Color.LIGHTBLUE, 
        cctv: Cesium.Color.AQUA, 
        radio: Cesium.Color.MAGENTA, 
        traffic: Cesium.Color.CRIMSON,
        webtris: Cesium.Color.DARKORANGE,
        // NEW COLORS
        germanTraffic: Cesium.Color.GOLD,
        finlandTraffic: Cesium.Color.DARKTURQUOISE,
        londonDisruptions: Cesium.Color.ORANGERED
    };
    return c[k] || Cesium.Color.WHITE;
}
```

---

## 📊 DATA SOURCE COMPARISON

| Source | Difficulty | Reliability | Data Quality | Rate Limit |
|--------|------------|-------------|--------------|------------|
| **German Autobahn** | Easy | High | Good | None |
| **Finland Digitraffic** | Easy | Very High | Excellent | None |
| **TFL Disruptions** | Easy | High | Good | 500/min |
| **Catalonia XML** | Medium | Medium | Good | None |
| **Netherlands NDW** | Hard | High | Excellent | Registration |
| **UK TrafficEngland** | Medium | High | Good | Registration |
| **France** | Medium | Medium | Good | Varies |

---

## 🚀 QUICK START

1. **Copy the new server.js** code above
2. **Update your index.html** with new layers
3. **Restart the server:**
   ```bash
   npm start
   ```
4. **Check health endpoint:**
   ```bash
   curl http://localhost:3000/health
   ```

---

## ⚠️ KNOWN LIMITATIONS

1. **German API:** Some autobahns may return empty data during low-traffic periods
2. **Finland API:** Coordinates may be on road segments, not exact incident locations
3. **TFL API:** Free tier has rate limits (500 requests/minute)
4. **Catalonia:** XML structure may change - verify before production use

---

## 🔮 FUTURE ENHANCEMENTS

- **Add Telraam data** for crowd-sourced traffic counts
- **Integrate Norway Statens Vegvesen** (requires registration)
- **Add Netherlands NDW** (requires VILD location table)
- **Add Paris traffic data** from OpenDataSoft

---

*Generated for WorldView v1.0.0 - 2026-02-26*
