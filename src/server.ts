import "dotenv/config";
import express from "express";
import pino from "pino";
import pinoHttp from "pino-http";
import { z } from "zod";
import { computeRoutesGoogle } from "./services/googleRoutes.js";
import { scoreAndRankRoutes } from "./services/scoring.js";
import { getProfileById, getActiveZones, insertRouteEvent } from "./services/storage.js";

const log = pino({ level: process.env.LOG_LEVEL ?? "info" });

const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(pinoHttp({ logger: log }));

app.get("/healthz", (_req, res) => res.status(200).send("ok"));

const LatLngSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

const ComfortProfileSchema = z.object({
  experienceLevel: z.enum(["new", "medium", "confident"]).default("medium"),
  weights: z.object({
    highway: z.number().nonnegative().default(4),
    leftTurn: z.number().nonnegative().default(3),
    uTurn: z.number().nonnegative().default(6),
    complex: z.number().nonnegative().default(2),
    time: z.number().nonnegative().default(1.2),
    zones: z.record(z.string(), z.number().nonnegative()).default({}),
  }),
  hardAvoids: z.object({
    avoidHighways: z.boolean().optional(),
    avoidTolls: z.boolean().optional(),
    avoidFerries: z.boolean().optional(),
  }).default({}),
});

const RequestSchema = z.object({
  origin: LatLngSchema,
  destination: LatLngSchema,
  departAt: z.string().datetime().optional(),
  candidatePolicy: z.object({
    maxCandidates: z.number().int().min(1).max(12).optional(),
  }).optional(),

  // Mode A: inline profile (device-local)
  profile: ComfortProfileSchema.optional(),

  // Mode B: profileId (server-stored)
  profileId: z.string().uuid().optional(),

  // Optional user context (for events / server profiles)
  userId: z.string().uuid().optional(),
});

app.post("/v1/routes/comfort", async (req, res) => {
  try {
    const input = RequestSchema.parse(req.body);

    const maxCandidates =
      input.candidatePolicy?.maxCandidates ??
      Number(process.env.DEFAULT_MAX_CANDIDATES ?? 6);

    const profile =
      input.profile ??
      (input.profileId
        ? await getProfileById(input.profileId, input.userId)
        : null);

    if (!profile) {
      return res.status(400).json({
        error:
          "Missing profile. Provide `profile` inline (recommended for MVP) or `profileId` for DB-backed profiles.",
      });
    }

    // Load zones (optional)
    const zones = await getActiveZones();

    // 1) Baseline routes (alternatives enabled)
    const baseline = await computeRoutesGoogle({
      origin: input.origin,
      destination: input.destination,
      departAt: input.departAt,
      alternatives: true,
      routeModifiers: {
        avoidHighways: false,
        avoidTolls: Boolean(profile.hardAvoids.avoidTolls),
        avoidFerries: Boolean(profile.hardAvoids.avoidFerries),
      },
    });

    // 2) Avoid-highways variant (alternatives enabled)
    const avoidHighways = await computeRoutesGoogle({
      origin: input.origin,
      destination: input.destination,
      departAt: input.departAt,
      alternatives: true,
      routeModifiers: {
        avoidHighways: true,
        avoidTolls: Boolean(profile.hardAvoids.avoidTolls),
        avoidFerries: Boolean(profile.hardAvoids.avoidFerries),
      },
    });

    const candidates = [
      ...baseline.map((r) => ({ route: r, variant: "baseline" as const })),
      ...avoidHighways.map((r) => ({ route: r, variant: "avoidHighways" as const })),
    ].slice(0, maxCandidates);

    const ranked = scoreAndRankRoutes({
      candidates,
      profile,
      zones,
    });

    // emit "shown" events (optional)
    if (input.userId) {
      await Promise.all(
        ranked.routes.map((r) =>
          insertRouteEvent({
            userId: input.userId!,
            profileId: input.profileId ?? null,
            eventType: "shown",
            providerRouteId: r.providerRouteId,
            payload: { comfortScore: r.comfortScore, labels: r.tags, variant: r.variant },
          }),
        ),
      );
    }

    return res.json(ranked);
  } catch (err: any) {
    req.log?.error({ err }, "request failed");
    const message = err?.issues ? "Invalid request" : (err?.message ?? "Unknown error");
    return res.status(400).json({ error: message, details: err?.issues ?? undefined });
  }
});

app.post("/v1/events", async (req, res) => {
  // Minimal event ingestion endpoint for app telemetry.
  const schema = z.object({
    userId: z.string().uuid(),
    profileId: z.string().uuid().nullable().optional(),
    eventType: z.enum(["selected", "reroute", "cancel"]),
    providerRouteId: z.string(),
    payload: z.record(z.string(), z.any()).optional(),
  });

  try {
    const e = schema.parse(req.body);
    await insertRouteEvent({
      userId: e.userId,
      profileId: e.profileId ?? null,
      eventType: e.eventType,
      providerRouteId: e.providerRouteId,
      payload: e.payload ?? {},
    });
    return res.status(204).send();
  } catch (err: any) {
    return res.status(400).json({ error: err?.message ?? "Invalid event" });
  }
});

const port = Number(process.env.PORT ?? 8080);
app.listen(port, () => log.info({ port }, "Comfort Routing API listening"));
