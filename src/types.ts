export type LatLng = { lat: number; lng: number };

export type ComfortProfile = {
  experienceLevel: "new" | "medium" | "confident";
  weights: {
    highway: number;
    leftTurn: number;
    uTurn: number;
    complex: number;
    time: number;
    zones: Record<string, number>;
  };
  hardAvoids: {
    avoidHighways?: boolean;
    avoidTolls?: boolean;
    avoidFerries?: boolean;
  };
};

export type Zone = {
  id: string;
  type: string; // downtown|airport|canyon (extensible)
  name: string;
  severity: number; // 1..5
  geom: GeoJSON.Polygon | GeoJSON.MultiPolygon;
};

export type CandidateRoute = {
  providerRouteId: string;
  polyline: string; // encoded polyline
  durationSec: number;
  distanceM: number;
  steps: Array<{ maneuver?: string; instruction?: string }>;
};

export type RankedRoute = {
  id: "calmest" | "calmer" | "fastest";
  variant: "baseline" | "avoidHighways";
  providerRouteId: string;
  polyline: string;
  etaSeconds: number;
  distanceMeters: number;
  comfortScore: number;
  breakdown: Array<{ feature: string; value: number | string; penalty: number }>;
  tags: string[];
};

export type RoutesResponse = {
  routes: RankedRoute[];
  fastestEtaSeconds: number;
};
