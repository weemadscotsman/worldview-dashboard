# WorldView App - Security & Data Feed Audit Report

**Date:** 2026-02-26  
**Auditor:** Kimi Code CLI  
**App Version:** 1.0.0  

---

## 🚨 CRITICAL SECURITY ISSUES

### 1. EXPOSED API KEYS IN `.env` (CRITICAL)
**Status:** 🔴 CRITICAL - IMMEDIATE ACTION REQUIRED

The `.env` file contains **real, valid API keys** that are exposed:

| Service | Exposed Credential | Risk Level |
|---------|-------------------|------------|
| Cesium Ion | JWT Token (eyJhbGciOiJIUzI1Ni...) | 🔴 HIGH |
| Google Maps | API Key (AIzaSyCOlnPOJ8MC...) | 🔴 HIGH |
| OpenSky Network | Username/Password | 🔴 HIGH |

**Impact:**
- Anyone with access to this file can use your API quotas
- Potential for unexpected billing charges
- Unauthorized access to your Cesium Ion account
- OpenSky credentials could be revoked for API abuse

**Recommendation:**
```bash
# 1. Immediately rotate these keys:
# - Cesium Ion: https://cesium.com/ion/tokens
# - Google Maps: https://console.cloud.google.com/apis/credentials
# - OpenSky: Change password at https://opensky-network.org/

# 2. Add .env to .gitignore (if not already)
echo ".env" >> .gitignore

# 3. Never commit real keys to version control
```

---

### 2. MIXED CONTENT VULNERABILITY (HIGH)
**File:** `server.js` line 130

```javascript
const res = await axios.get('http://webtris.nationalhighways.co.uk/api/v1.0/sites');
```

**Issue:** HTTP endpoint in HTTPS environment will cause mixed content errors.

**Fix:**
```javascript
// Change to HTTPS if available, or add error handling
const res = await axios.get('https://webtris.nationalhighways.co.uk/api/v1.0/sites')
    .catch(() => ({ data: { sites: [] } })); // Graceful fallback
```

---

### 3. EMPTY ERROR HANDLING (MEDIUM)
**Files:** Throughout `server.js` (lines 50, 59, 66, 73, 80, 87, 94, 101, 108, 115, 125, 132)

Every data fetch function uses empty catch blocks:
```javascript
try {
    // fetch data
} catch (e) {}
```

**Risk:** Failures are silently swallowed. No logging, no monitoring, no alerts.

**Fix:**
```javascript
} catch (e) {
    console.error(`[DATA ERROR] ${task.name}:`, e.message);
    // Optionally: Send to monitoring service (Sentry, etc.)
}
```

---

## 📊 DATA FEED AUDIT

### Active Data Sources (12 Total)

| # | Data Feed | URL | Status | Auth | Rate Limit | Reliability |
|---|-----------|-----|--------|------|------------|-------------|
| 1 | **ADS-B Exchange** | `opendata.adsb.fi/v2/all` | ✅ Active | ❌ None | Unknown | 🟢 High |
| 2 | **MBTA Transit** | `api-v3.mbta.com/vehicles` | ✅ Active | ❌ None | Unknown | 🟢 High |
| 3 | **CelesTrak Satellites** | `celestrak.org/NORAD/elements/gp.php` | ✅ Active | ❌ None | Unknown | 🟢 High |
| 4 | **USGS Earthquakes** | `earthquake.usgs.gov/.../all_day.geojson` | ✅ Active | ❌ None | Unknown | 🟢 High |
| 5 | **NASA EONET** | `eonet.gsfc.nasa.gov/api/v3/events` | ✅ Active | ❌ None | Unknown | 🟢 High |
| 6 | **Volcano Data** | `raw.githubusercontent.com/OTI-G/...` | ⚠️ Community | ❌ None | GitHub limits | 🟡 Medium |
| 7 | **OpenAQ** | `api.openaq.org/v2/latest` | ✅ Active | ❌ None | Unknown | 🟢 High |
| 8 | **Radio Browser** | `at1.api.radio-browser.info/...` | ✅ Active | ❌ None | Unknown | 🟢 High |
| 9 | **Aviation Weather** | `aviationweather.gov/api/data/metar` | ✅ Active | ❌ None | Unknown | 🟢 High |
| 10 | **TfL CCTV** | `api.tfl.gov.uk/Place/Type/JamCam` | ✅ Active | ❌ None | Unknown | 🟢 High |
| 11 | **NYC Traffic** | `data.cityofnewyork.us/resource/...` | ✅ Active | ❌ None | SODA limits | 🟢 High |
| 12 | **WebTRIS UK** | `webtris.nationalhighways.co.uk/...` | ⚠️ HTTP Only | ❌ None | Unknown | 🟡 Medium |

### Data Feed Issues

#### Issue A: Unused OpenSky Credentials
**Status:** 🟡 Inconsistency

The `.env` contains OpenSky credentials but the code uses ADS-B Exchange (opendata.adsb.fi).

**Fix Options:**
1. Remove unused OpenSky credentials from `.env`
2. OR implement OpenSky as fallback/alternative source

#### Issue B: No Rate Limiting on Outbound Requests
**Status:** 🟡 Warning

The app fetches data every 10 seconds with no rate limiting:
```javascript
(async () => { while(true) { await runSequence(); await sleep(10000); } })();
```

**Risk:** Could hit API rate limits or be blocked.

**Recommendation:** Add jitter and exponential backoff:
```javascript
const jitter = Math.random() * 2000;
await sleep(10000 + jitter);
```

#### Issue C: No Data Validation
**Status:** 🟡 Warning

Incoming data is not validated before use:
```javascript
dataStore.flights = all.slice(0, 500); // What if all is undefined?
```

**Recommendation:** Add schema validation using zod or joi.

---

## 🏗️ ARCHITECTURE AUDIT

### Strengths ✅
1. **WebSocket for real-time updates** - Efficient push architecture
2. **CORS enabled** - Allows frontend flexibility
3. **Modular data fetchers** - Easy to add/remove sources
4. **In-memory caching** - Fast data access

### Weaknesses ⚠️

| Issue | Severity | Description |
|-------|----------|-------------|
| No Persistence | Medium | Data lost on server restart |
| Single Thread | Medium | Node.js event loop can block |
| No Health Checks | Low | No `/health` endpoint for monitoring |
| No Input Validation | Medium | API params not sanitized |
| Hardcoded Limits | Low | `slice(0, 500)` magic numbers |
| No Retry Logic | Medium | Failed requests not retried |

---

## 🔧 RECOMMENDATIONS

### Immediate Actions (Do Now)

1. **Rotate Exposed API Keys**
   ```bash
   # Cesium Ion
   # Go to: https://cesium.com/ion/tokens
   # Delete old token, create new one
   
   # Google Maps
   # Go to: https://console.cloud.google.com/apis/credentials
   # Regenerate API key
   
   # OpenSky
   # Change password at: https://opensky-network.org/
   ```

2. **Add `.env` to `.gitignore`**
   ```bash
   echo ".env" >> .gitignore
   git rm --cached .env  # If already committed
   ```

3. **Fix HTTP Endpoint**
   ```javascript
   // server.js line 130
   const res = await axios.get('https://webtris.nationalhighways.co.uk/api/v1.0/sites')
       .catch(() => ({ data: { sites: [] } }));
   ```

### Short-term Improvements

1. **Add Proper Error Logging**
   ```javascript
   const winston = require('winston');
   const logger = winston.createLogger({
       format: winston.format.json(),
       transports: [new winston.transports.Console()]
   });
   
   // Use in catch blocks
   } catch (e) {
       logger.error(`[${task.name}] ${e.message}`);
   }
   ```

2. **Add Health Check Endpoint**
   ```javascript
   app.get('/health', (req, res) => {
       res.json({
           status: 'ok',
           uptime: process.uptime(),
           timestamp: Date.now(),
           feeds: Object.entries(dataStore).map(([k, v]) => ({
               name: k,
               count: v.length,
               lastUpdate: Date.now() // Track per-feed
           }))
       });
   });
   ```

3. **Add Rate Limiting**
   ```bash
   npm install express-rate-limit
   ```
   ```javascript
   const rateLimit = require('express-rate-limit');
   app.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 100 }));
   ```

### Long-term Considerations

1. **Add Data Persistence** - Redis or MongoDB for historical data
2. **Implement Circuit Breaker** - For resilient API calls
3. **Add Authentication** - If exposing to public internet
4. **Dockerize** - For consistent deployments
5. **Add Tests** - Unit and integration tests

---

## 📈 CURRENT PERFORMANCE

### Data Update Frequency
- **Flight Data:** Every ~12 seconds (within sequence)
- **Full Cycle:** Every 10 seconds (all feeds)
- **WebSocket Push:** Real-time on each update

### Memory Usage Estimate
```
Max items per feed: ~500
Estimated memory: ~10-20MB for data store
```

---

## ✅ AUDIT SUMMARY

| Category | Score | Notes |
|----------|-------|-------|
| **Security** | 🔴 4/10 | Exposed keys, mixed content |
| **Reliability** | 🟡 6/10 | Silent failures, no retry |
| **Data Quality** | 🟢 8/10 | Good sources, real-time |
| **Code Quality** | 🟡 6/10 | Basic error handling |
| **Architecture** | 🟡 6/10 | Simple but functional |

**Overall:** 🟡 **6/10** - Functional but needs security fixes immediately.

---

## 🎯 PRIORITY FIX CHECKLIST

- [ ] Rotate Cesium Ion token
- [ ] Rotate Google Maps API key
- [ ] Change OpenSky password
- [ ] Add `.env` to `.gitignore`
- [ ] Fix WebTRIS HTTP endpoint
- [ ] Add error logging to all catch blocks
- [ ] Add `/health` endpoint
- [ ] Add input validation
- [ ] Add rate limiting
- [ ] Document all data sources

---

*Report generated by Kimi Code CLI - 2026-02-26*
