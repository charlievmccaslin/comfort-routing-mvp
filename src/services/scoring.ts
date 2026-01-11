import polyline from "@mapbox/polyline";
import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import { point } from "@turf/helpers";
import distance from "@turf/distance";
import { CandidateRoute, ComfortProfile, Zone, RoutesResponse, RankedRoute } from "../types.js";

type Candidate = { route: CandidateRoute; variant: "baseline" | "avoidHighways" };

export function scoreAndRankRoutes(args: {
  candidates: Candidate[];
  profile: ComfortProfile;
  zones: Zone[];
}): RoutesResponse {
  const fastestSec = Math.min(...args.candidates.map((c) => c.route.durationSec));

  const scored = args.candidates.map((c) => {
    const { comfortScore, breakdown, tags } = scoreRoute({
      route: c.route,
      variant: c.variant,
      profile: args.profile,
      zones: args.zones,
      fastestSec,
    });

    return {
      variant: c.variant,
      providerRouteId: c.route.providerRouteId,
      polyline: c.route.polyline,
      etaSeconds: c.route.durationSec,
      distanceMeters: c.route.distanceM,
      comfortScore,
      breakdown,
      tags,
    };
  });

  // Rank by comfort (descending), tie-breaker by ETA (ascending)
  scored.sort((a, b) => b.comfortScore - a.comfortScore || a.etaSeconds - b.etaSeconds);

  // Ensure result includes: calmest (best comfort), calmer (2nd best comfort), and
  // the global fastest route (by ETA). If the global fastest isn't in the top-2
  // by comfort, include it and drop the lowest-ranked item so we always return 3.
  const calmest = scored[0];
  const calmer = scored[1];
  const fastestCandidate = scored.reduce((best, cur) => (cur.etaSeconds < best.etaSeconds ? cur : best), scored[0]);

  const selected: typeof scored = [];
  const pushIfUnique = (r: any) => {
    if (!selected.find((s) => s.providerRouteId === r.providerRouteId)) selected.push(r);
  };

  if (calmest) pushIfUnique(calmest);
  if (calmer) pushIfUnique(calmer);
  if (fastestCandidate) pushIfUnique(fastestCandidate);

  // Fill up to 3 with next best comfort routes (skip duplicates)
  for (let i = 2; selected.length < 3 && i < scored.length; i++) {
    pushIfUnique(scored[i]);
  }

  // Final labeling: 0=>calmest, 1=>calmer, 2=>fastest
  const labeled: RankedRoute[] = selected.slice(0, 3).map((r, idx) => ({
    id: idx === 0 ? "calmest" : idx === 1 ? "calmer" : "fastest",
    ...r,
  }));

  return { routes: labeled, fastestEtaSeconds: fastestSec };
}

function decodePolyline(encoded: string): Array<{ lat: number; lng: number }> {
  const coords = polyline.decode(encoded); // [lat, lng]
  return coords.map(([lat, lng]) => ({ lat, lng }));
}

function countManeuvers(steps: CandidateRoute["steps"]) {
  let leftTurns = 0;
  let uTurns = 0;

  for (const s of steps ?? []) {
    const m = (s.maneuver ?? "").toLowerCase();
    if (m.includes("uturn")) uTurns++;
    if (m.includes("left")) leftTurns++;
  }
  return { leftTurns, uTurns };
}

function computeZoneOverlapKm(points: Array<{ lat: number; lng: number }>, zones: Zone[]) {
  const out: Record<string, number> = {};
  for (const z of zones) out[z.type] = 0;

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];

    const mid = { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 };

    const segKm = distance(point([a.lng, a.lat]), point([b.lng, b.lat]), { units: "kilometers" });

    for (const z of zones) {
      const inside = booleanPointInPolygon(point([mid.lng, mid.lat]), z.geom as any);
      if (inside) {
        const severity = Math.max(1, Math.min(5, z.severity));
        out[z.type] += segKm * severity;
      }
    }
  }
  return out;
}

function inferHighwayKm(route: CandidateRoute, variant: Candidate["variant"]) {
  // MVP heuristic:
  // - avoidHighways variant should have minimal highway exposure.
  // Replace with provider road-class metadata if/when you request it.
  const km = route.distanceM / 1000;
  return variant === "avoidHighways" ? km * 0.05 : km * 0.35;
}

function scoreRoute(args: {
  route: CandidateRoute;
  variant: Candidate["variant"];
  profile: ComfortProfile;
  zones: Zone[];
  fastestSec: number;
}) {
  const pts = decodePolyline(args.route.polyline);
  const { leftTurns, uTurns } = countManeuvers(args.route.steps);
  const zoneKm = computeZoneOverlapKm(pts, args.zones);

  const highwayKm = inferHighwayKm(args.route, args.variant);
  const timeDeltaMin = Math.max(0, (args.route.durationSec - args.fastestSec) / 60);

  const w = args.profile.weights;

  const penalty =
    w.highway * highwayKm +
    w.leftTurn * leftTurns +
    w.uTurn * uTurns +
    w.time * timeDeltaMin +
    Object.entries(zoneKm).reduce((acc, [type, km]) => acc + (w.zones[type] ?? 0) * km, 0);

  const comfortScore = clamp(100 - penalty, 0, 100);

  const breakdown = [
    { feature: "highway_km", value: round2(highwayKm), penalty: round2(w.highway * highwayKm) },
    { feature: "left_turns", value: leftTurns, penalty: round2(w.leftTurn * leftTurns) },
    { feature: "u_turns", value: uTurns, penalty: round2(w.uTurn * uTurns) },
    { feature: "time_delta_min", value: round2(timeDeltaMin), penalty: round2(w.time * timeDeltaMin) },
    ...Object.entries(zoneKm).map(([type, km]) => ({
      feature: `${type}_km`,
      value: round2(km),
      penalty: round2((w.zones[type] ?? 0) * km),
    })),
  ];

  const tags: string[] = [];
  if (highwayKm < (args.route.distanceM / 1000) * 0.15) tags.push("Avoids highways");
  if (leftTurns <= 1) tags.push("Fewer left turns");
  if (Object.values(zoneKm).reduce((a, b) => a + b, 0) === 0) tags.push("Avoids stress zones");

  return { comfortScore, breakdown, tags };
}

function clamp(x: number, min: number, max: number) {
  return Math.max(min, Math.min(max, x));
}
function round2(n: number) {
  return Math.round(n * 100) / 100;
}
