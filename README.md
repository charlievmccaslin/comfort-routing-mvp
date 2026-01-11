# Comfort Routing MVP (Google Routes API + Comfort Score)

Backend service that:
- Calls **Google Routes API v2** (`directions/v2:computeRoutes`) to generate candidate routes
- Computes a **Comfort Score** using maneuvers + geofence overlap (downtown/airport/canyon polygons)
- Returns ranked route alternatives + score breakdown
- Optional Postgres/PostGIS persistence for profiles, zones, and events

## Quick start (local)

### 1) Prereqs
- Node.js 20+
- (Optional) Docker + Postgres with PostGIS

### 2) Install
```bash
npm install
cp .env.example .env
# set GOOGLE_MAPS_API_KEY
```

### 3) Run
```bash
npm run dev
# http://localhost:8080/healthz
```

## Running with Postgres/PostGIS (optional)
```bash
docker compose up -d
# Apply migrations (creates tables + PostGIS extension)
npm run db:migrate
```

## Request example
```bash
curl -s http://localhost:8080/v1/routes/comfort \
  -H 'Content-Type: application/json' \
  -d '{
    "origin": {"lat": 34.0522, "lng": -118.2437},
    "destination": {"lat": 34.1397, "lng": -118.0353},
    "candidatePolicy": {"maxCandidates": 6},
    "profile": {
      "experienceLevel": "new",
      "weights": { "highway": 6, "leftTurn": 4, "uTurn": 8, "complex": 2, "time": 1.5,
        "zones": {"downtown": 3, "airport": 5, "canyon": 7}
      },
      "hardAvoids": { "avoidHighways": false }
    }
  }' | jq
```

## Cloud Run deployment (Google Cloud)
```bash
# build + deploy
./scripts/deploy-cloudrun.sh \
  --project YOUR_PROJECT \
  --region us-central1 \
  --service comfort-routing \
  --set-env GOOGLE_MAPS_API_KEY=... \
  --set-env DATABASE_URL=...
```

## Notes on "account system"
This service supports two modes:
1) **Device-local profiles**: send `profile` inline in the request (no DB required).
2) **Server profiles**: send `profileId` (requires `DATABASE_URL`).

For MVP, option (1) is simplest and matches "Not sure" on accounts.


## Security / Secrets

- **Do not commit secrets:** Keep real API keys and credentials out of git. Add them to a local `.env` (which is ignored).
- **Use the example file:** Copy `.env.example` to `.env` and populate values locally.
- **If you accidentally committed a secret:** Remove it from the repo history (see `git rm --cached .env` and use `git filter-repo` or the BFG to fully scrub history), then rotate the secret in the provider (Google Cloud).

Example local setup:
```bash
cp .env.example .env
# edit .env and set GOOGLE_MAPS_API_KEY
```

