-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Profiles
CREATE TABLE IF NOT EXISTS comfort_profiles (
  id uuid PRIMARY KEY,
  user_id uuid NULL,
  name text NOT NULL DEFAULT 'Default',
  experience_level text NOT NULL CHECK (experience_level IN ('new','medium','confident')),
  weights_json jsonb NOT NULL,
  hard_avoids_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Zones (polygons)
CREATE TABLE IF NOT EXISTS geofence_zones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL,
  name text NOT NULL,
  geom geometry(MultiPolygon, 4326) NOT NULL,
  severity int NOT NULL DEFAULT 1 CHECK (severity BETWEEN 1 AND 5),
  active boolean NOT NULL DEFAULT true
);
CREATE INDEX IF NOT EXISTS geofence_zones_gix ON geofence_zones USING GIST (geom);

-- Events
CREATE TABLE IF NOT EXISTS route_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  profile_id uuid NULL,
  event_type text NOT NULL CHECK (event_type IN ('shown','selected','reroute','cancel')),
  provider_route_id text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS route_events_user_time ON route_events (user_id, created_at DESC);
