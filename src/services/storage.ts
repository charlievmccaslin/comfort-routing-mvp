import { Pool } from "pg";
import { ComfortProfile, Zone } from "../types.js";

const databaseUrl = process.env.DATABASE_URL;
const pool = databaseUrl ? new Pool({ connectionString: databaseUrl }) : null;

async function query<T>(sql: string, params: any[] = []): Promise<T[]> {
  if (!pool) return [];
  const res = await pool.query(sql, params);
  return res.rows as T[];
}

export async function getProfileById(profileId: string, userId?: string | undefined): Promise<ComfortProfile | null> {
  if (!pool) return null;

  const rows = await query<any>(
    `SELECT experience_level, weights_json, hard_avoids_json
     FROM comfort_profiles
     WHERE id = $1 AND ($2::uuid IS NULL OR user_id = $2::uuid)
     LIMIT 1`,
    [profileId, userId ?? null],
  );

  if (!rows[0]) return null;

  return {
    experienceLevel: rows[0].experience_level,
    weights: rows[0].weights_json,
    hardAvoids: rows[0].hard_avoids_json ?? {},
  } satisfies ComfortProfile;
}

export async function getActiveZones(): Promise<Zone[]> {
  if (!pool) return [];

  // Return GeoJSON from PostGIS
  const rows = await query<any>(
    `SELECT id::text, type, name, severity,
            ST_AsGeoJSON(geom)::json as geom
     FROM geofence_zones
     WHERE active = true`,
  );

  return rows.map((r) => ({
    id: r.id,
    type: r.type,
    name: r.name,
    severity: Number(r.severity ?? 1),
    geom: r.geom,
  })) as Zone[];
}

export async function insertRouteEvent(args: {
  userId: string;
  profileId: string | null;
  eventType: "shown" | "selected" | "reroute" | "cancel";
  providerRouteId: string;
  payload: Record<string, any>;
}): Promise<void> {
  if (!pool) return;

  await pool.query(
    `INSERT INTO route_events (id, user_id, profile_id, event_type, provider_route_id, payload, created_at)
     VALUES (gen_random_uuid(), $1, $2, $3, $4, $5::jsonb, now())`,
    [args.userId, args.profileId, args.eventType, args.providerRouteId, JSON.stringify(args.payload ?? {})],
  );
}
