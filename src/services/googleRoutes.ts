import { LatLng, CandidateRoute } from "../types.js";

type ComputeRoutesParams = {
  origin: LatLng;
  destination: LatLng;
  departAt?: string;
  alternatives: boolean;
  routeModifiers: {
    avoidHighways: boolean;
    avoidTolls: boolean;
    avoidFerries: boolean;
  };
};

function parseDurationSeconds(duration: string | undefined): number {
  // Google returns duration like "1234s"
  if (!duration) return 0;
  const m = /^([0-9]+)s$/.exec(duration);
  return m ? Number(m[1]) : 0;
}

/**
 * Google Routes API v2 adapter.
 * Docs: https://routes.googleapis.com/directions/v2:computeRoutes
 */
export async function computeRoutesGoogle(params: ComputeRoutesParams): Promise<CandidateRoute[]> {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey) throw new Error("Missing GOOGLE_MAPS_API_KEY");

  const url = "https://routes.googleapis.com/directions/v2:computeRoutes";

  const body: any = {
    origin: {
      location: { latLng: { latitude: params.origin.lat, longitude: params.origin.lng } },
    },
    destination: {
      location: { latLng: { latitude: params.destination.lat, longitude: params.destination.lng } },
    },
    travelMode: "DRIVE",
    computeAlternativeRoutes: params.alternatives,
    routeModifiers: {
      avoidHighways: params.routeModifiers.avoidHighways,
      avoidTolls: params.routeModifiers.avoidTolls,
      avoidFerries: params.routeModifiers.avoidFerries,
    },
  };

  if (params.departAt) {
    body.departureTime = params.departAt; // RFC3339 string
  }

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": apiKey,
      // Keep response small/cost-effective. Add more fields only if needed.
      "X-Goog-FieldMask":
        "routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline,routes.legs.steps.navigationInstruction,routes.routeToken",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Google Routes API error: ${res.status} ${text}`);
  }

  const json: any = await res.json();
  const routes: any[] = json.routes ?? [];

  return routes
    .filter((r) => r?.polyline?.encodedPolyline)
    .map((r) => ({
      providerRouteId: r.routeToken ?? r.polyline.encodedPolyline.slice(0, 16),
      polyline: r.polyline.encodedPolyline,
      durationSec: parseDurationSeconds(r.duration),
      distanceM: Number(r.distanceMeters ?? 0),
      steps:
        (r.legs?.[0]?.steps ?? []).map((s: any) => ({
          maneuver: s?.navigationInstruction?.maneuver,
          instruction: s?.navigationInstruction?.instructions,
        })) ?? [],
    })) as CandidateRoute[];
}
