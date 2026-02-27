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
    flights: [], military: [], transit: [], satellites: [], maritime: [],
    earthquakes: [], wildfires: [], airquality: [], volcanoes: [],
    weather: [], cctv: [], radio: [], traffic: [], gdacs: [], lightning: [],
    gdelt: [], radiation: [], powerplants: [],
    history: {
        flights: new Map(),
        military: new Map(),
        satellites: new Map()
    }
};

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

function updateHistory(layer, id, data) {
    if (!dataStore.history[layer]) return;
    if (!dataStore.history[layer].has(id)) {
        dataStore.history[layer].set(id, []);
    }
    const h = dataStore.history[layer].get(id);
    h.push({ 
        lat: data.lat, 
        lon: data.lon, 
        alt: data.alt || 0, 
        heading: data.heading || 0, 
        velocity: data.velocity || 0,
        time: Date.now() 
    });
    if (h.length > 50) h.shift();
}

function broadcast() {
    const msg = JSON.stringify({ 
        type: 'update', 
        data: {
            ...dataStore,
            history: {
                flights: Array.from(dataStore.history.flights.entries()),
                military: Array.from(dataStore.history.military.entries()),
                satellites: Array.from(dataStore.history.satellites.entries())
            }
        }
    });
    wss.clients.forEach(c => { if (c.readyState === WebSocket.OPEN) c.send(msg); });
}

async function runSequence() {
    console.log("[SYSTEM] Gathering Intel...");
    const tasks = [
        fetchADSBFIData, fetchCelesTrakTLE, fetchTransitData, fetchEarthquakes, 
        fetchNASAEvents, fetchVolcanoData, fetchAirQualityData, fetchRadioData, 
        fetchWeatherData, fetchCCTVData, fetchTrafficData, fetchGDACS, 
        fetchMaritimeData, fetchLightningData, fetchGDELTNews, fetchSafecast,
        fetchPowerPlants
    ];
    for (const task of tasks) {
        try { 
            await task(); 
            broadcast(); 
        } catch (e) { 
            console.error(`[ERROR] ${task.name}:`, e.message); 
        }
        await sleep(1000);
    }
}

async function fetchADSBFIData() {
    try {
        const res = await axios.get('https://opendata.adsb.fi/v2/all', { timeout: 15000 });
        if (res.data?.aircraft) {
            const all = res.data.aircraft.filter(a => a.lat && a.lon).map(a => {
                const item = {
                    id: a.hex, 
                    callsign: (a.flight || 'UNK').trim(), 
                    type: a.t || 'UNK', 
                    alt: (a.alt_baro || 0) * 0.3048, 
                    velocity: (a.gs || 0) * 0.514444, 
                    heading: a.track || 0, 
                    lat: a.lat, 
                    lon: a.lon
                };
                updateHistory('flights', item.id, item);
                return item;
            });
            dataStore.flights = all.slice(0, 1000); 
            const mil = all.filter(a => ['RCH','GHOST','RAVEN','FORTE','DUKE','BOLT','COBRA','METAL','HANK','LAGO','MAGMA','NACHO','DRAGON','SPY','U2'].some(p => a.callsign.startsWith(p)));
            mil.forEach(m => updateHistory('military', m.id, m));
            dataStore.military = mil;
        }
    } catch (e) { console.error('[ADS-B Error]', e.message); }
}

async function fetchCelesTrakTLE() {
    try {
        // Fetch ISS and Starlink specifically for high-value visualization
        const res = await axios.get('https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=tle');
        const lines = res.data.split('\n');
        const sats = [];
        // Limit to 500 satellites for performance
        for (let i = 0; i < Math.min(lines.length - 2, 1500); i += 3) {
            const name = lines[i].trim();
            const tle1 = lines[i+1].trim();
            const tle2 = lines[i+2].trim();
            if (name && tle1 && tle2) {
                sats.push({ name, tle1, tle2, id: tle2.substring(2, 7) });
            }
        }
        dataStore.satellites = sats;
    } catch (e) { console.error('[TLE Error]', e.message); }
}

async function fetchTrafficData() {
    let allTraffic = [];
    
    // 1. NYC Traffic
    try {
        const nyc = await axios.get('https://data.cityofnewyork.us/resource/i4gi-tjb9.json?$limit=200');
        if (Array.isArray(nyc.data)) {
            allTraffic = allTraffic.concat(nyc.data.map(t => {
                const pt = t.link_points?.split(' ')[0]?.split(',');
                return pt ? { 
                    id: `us-${t.id}`, lat: Number(pt[0]), lon: Number(pt[1]), 
                    type: 'TRAFFIC_SPEED', country: 'US', countryName: 'USA',
                    road: t.road_name, velocity: (Number(t.speed) || 0) * 0.44704 
                } : null;
            }).filter(Boolean));
        }
    } catch (e) { console.error('[NYC Traffic Error]', e.message); }

    // 2. Germany Autobahn
    try {
        const autobahns = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9'];
        for (const road of autobahns) {
            try {
                const res = await axios.get(`https://autobahn.api.bund.dev/autobahn/${road}/warnings`, { timeout: 5000 });
                if (res.data?.warnings) {
                    allTraffic = allTraffic.concat(res.data.warnings.map(w => ({
                        id: `de-${w.identifier}`, title: w.title, country: 'DE', countryName: 'Germany',
                        lat: w.coordinate?.lat || w.startLcPoint?.coordinate?.lat,
                        lon: w.coordinate?.lng || w.startLcPoint?.coordinate?.lng,
                        type: 'INCIDENT', road: road, description: w.description?.[0]
                    })));
                }
            } catch (inner) {}
        }
    } catch (e) { console.error('[German Traffic Error]', e.message); }

    // 3. Finland Digitraffic
    try {
        const res = await axios.get('https://tie.digitraffic.fi/api/traffic-message/v1/messages?inactive=false');
        if (res.data?.features) {
            allTraffic = allTraffic.concat(res.data.features.map(f => ({
                id: `fi-${f.properties.id}`, type: 'CONDITION', country: 'FI', countryName: 'Finland',
                lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0],
                severity: f.properties.severity, description: f.properties.title
            })));
        }
    } catch (e) { console.error('[Finland Traffic Error]', e.message); }

    // 4. UK WebTRIS
    try {
        const res = await axios.get('https://webtris.nationalhighways.co.uk/api/v1.0/sites');
        if (res.data?.sites) {
            allTraffic = allTraffic.concat(res.data.sites.slice(0, 500).map(s => ({ 
                id: `uk-${s.Id}`, lat: s.Latitude, lon: s.Longitude, 
                country: 'GB', countryName: 'UK', type: 'SENSOR', road: s.Road 
            })));
        }
    } catch (e) { console.error('[UK Traffic Error]', e.message); }

    dataStore.traffic = allTraffic.filter(t => t.lat && t.lon);
}

async function fetchCCTVData() {
    let allCCTV = [];
    try {
        const tfl = await axios.get('https://api.tfl.gov.uk/Place/Type/JamCam');
        if (Array.isArray(tfl.data)) {
            allCCTV = allCCTV.concat(tfl.data.map(c => ({ 
                id: `tfl-${c.id}`, lat: c.lat, lon: c.lon, 
                image: c.additionalProperties.find(p=>p.key==='imageUrl')?.value 
            })).filter(c => c.image));
        }
    } catch (e) { console.error('[TFL CCTV Error]', e.message); }

    try {
        const austin = await axios.get('https://data.austintexas.gov/resource/8e9d-v2id.json?$limit=200');
        if (Array.isArray(austin.data)) {
            allCCTV = allCCTV.concat(austin.data.map(c => ({
                id: `atx-${c.camera_id}`, lat: Number(c.location_latitude), lon: Number(c.location_longitude),
                image: c.camera_image_url?.url || c.camera_image_url
            })).filter(c => c.image && c.lat && c.lon));
        }
    } catch (e) { console.error('[Austin CCTV Error]', e.message); }

    dataStore.cctv = allCCTV;
}

async function fetchGDACS() {
    try {
        const res = await axios.get('https://www.gdacs.org/xml/rss.xml');
        const parser = new xml2js.Parser();
        const result = await parser.parseStringPromise(res.data);
        const items = result.rss.channel[0].item;
        dataStore.gdacs = items.map(i => ({
            id: i.guid[0]._,
            title: i.title[0],
            lat: Number(i['geo:lat'][0]),
            lon: Number(i['geo:long'][0]),
            severity: i['gdacs:severity']?.[0] || 'Unknown'
        })).filter(i => i.lat && i.lon);
    } catch (e) { console.error('[GDACS Error]', e.message); }
}

async function fetchTransitData() {
    try {
        const res = await axios.get('https://api-v3.mbta.com/vehicles', { timeout: 10000 });
        if (res.data?.data) {
            dataStore.transit = res.data.data.map(v => ({
                id: v.id, lat: v.attributes.latitude, lon: v.attributes.longitude, status: v.attributes.current_status
            })).filter(v => v.lat && v.lon);
        }
    } catch (e) { console.error('[Transit Error]', e.message); }
}

async function fetchEarthquakes() {
    try {
        const res = await axios.get('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson');
        if (res.data?.features) {
            dataStore.earthquakes = res.data.features.map(f => ({ id: f.id, mag: f.properties.mag, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] }));
        }
    } catch (e) { console.error('[Earthquake Error]', e.message); }
}

async function fetchNASAEvents() {
    try {
        const res = await axios.get('https://eonet.gsfc.nasa.gov/api/v3/events?status=open');
        if (res.data?.events) {
            dataStore.wildfires = res.data.events.map(e => ({ id: e.id, type: e.categories[0].title, lat: e.geometry[0].coordinates[1], lon: e.geometry[0].coordinates[0] }));
        }
    } catch (e) { console.error('[NASA Events Error]', e.message); }
}

async function fetchVolcanoData() {
    try {
        const res = await axios.get('https://raw.githubusercontent.com/OTI-G/volcano-data/master/active-volcanoes.json');
        if (Array.isArray(res.data)) {
            dataStore.volcanoes = res.data.map(v => ({ id: v.number, name: v.name, lat: v.lat, lon: v.lon }));
        }
    } catch (e) { console.error('[Volcano Error]', e.message); }
}

async function fetchAirQualityData() {
    try {
        const res = await axios.get('https://api.openaq.org/v2/latest?limit=200');
        if (res.data?.results) dataStore.airquality = res.data.results.map(r => ({ id: r.location, lat: r.coordinates.latitude, lon: r.coordinates.longitude, val: r.measurements[0].value }));
    } catch (e) {}
}

async function fetchRadioData() {
    try {
        const res = await axios.get('https://at1.api.radio-browser.info/json/stations/topclick/100');
        if (Array.isArray(res.data)) {
            dataStore.radio = res.data.map(s => ({ id: s.stationuuid, name: s.name, lat: s.geo_lat, lon: s.geo_long, url: s.url_resolved }));
        }
    } catch (e) { console.error('[Radio Error]', e.message); }
}

async function fetchWeatherData() {
    try {
        const res = await axios.get('https://aviationweather.gov/api/data/metar?format=json&hours=1');
        if (Array.isArray(res.data)) dataStore.weather = res.data.map(w => ({ id: w.icaoId, lat: w.lat, lon: w.lon, temp: w.temp }));
    } catch (e) {}
}

async function fetchMaritimeData() {
    try {
        // Use Global Fishing Watch or similar if available, otherwise fallback
        const res = await axios.get('https://m-ais.com/api/v1/ships?limit=200').catch(() => null);
        if (res && res.data) dataStore.maritime = res.data.map(s => ({ id: s.mmsi, name: s.name, lat: s.lat, lon: s.lon, type: s.type }));
    } catch (e) {}
}

async function fetchLightningData() {
    try {
        const res = await axios.get('https://map.blitzortung.org/Data/Events/0.json').catch(() => null);
        if (res && res.data) dataStore.lightning = res.data.map((l, i) => ({ id: i, lat: l[0], lon: l[1], time: l[2] }));
    } catch (e) {}
}

async function fetchGDELTNews() {
    try {
        const res = await axios.get('https://api.gdeltproject.org/api/v2/geo/geo?query=(threat%20OR%20conflict%20OR%20protest%20OR%20cyber)&format=GeoJSON&timespan=1440&mode=PointData');
        if (res.data?.features) {
            dataStore.gdelt = res.data.features.map(f => ({
                id: f.properties.url, title: f.properties.html, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0]
            }));
        }
    } catch (e) {}
}

async function fetchSafecast() {
    try {
        const res = await axios.get('https://api.safecast.org/measurements.json?limit=200');
        if (Array.isArray(res.data)) {
            dataStore.radiation = res.data.map(m => ({
                id: m.id, val: m.value, unit: m.unit, lat: m.latitude, lon: m.longitude
            }));
        }
    } catch (e) {}
}

async function fetchPowerPlants() {
    try {
        const res = await axios.get('https://raw.githubusercontent.com/wri/global-power-plant-database/master/output_database/global_power_plant_database.csv');
        if (res.data) {
            const lines = res.data.split('\n').slice(1, 1500);
            dataStore.powerplants = lines.map(line => {
                const p = line.split(',');
                return { name: p[2], type: p[7], lat: Number(p[4]), lon: Number(p[5]) };
            }).filter(p => p.lat && p.lon);
        }
    } catch (e) {}
}

wss.on('connection', (ws) => {
    console.log('[WS] Client connected');
    ws.send(JSON.stringify({ 
        type: 'init', 
        data: {
            ...dataStore,
            history: {
                flights: Array.from(dataStore.history.flights.entries()),
                military: Array.from(dataStore.history.military.entries()),
                satellites: Array.from(dataStore.history.satellites.entries())
            }
        }
    }));
});

app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        uptime: process.uptime(),
        timestamp: new Date().toISOString(),
        feeds: Object.entries(dataStore).map(([name, data]) => ({
            name,
            count: Array.isArray(data) ? data.length : (data instanceof Map ? data.size : 0)
        }))
    });
});

app.get('/api/config', (req, res) => res.json({ 
    cesiumToken: process.env.CESIUM_ION_TOKEN, 
    googleMapsKey: process.env.GOOGLE_MAPS_API_KEY 
}));

(async () => { 
    console.log('[SYSTEM] Core Online');
    while(true) { 
        await runSequence(); 
        await sleep(10000); 
    } 
})();

server.listen(3000, () => console.log(`[SYSTEM] Live on Port 3000`));
