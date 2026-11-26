import {
  and,
  asc,
  desc,
  eq,
  inArray,
  or,
} from "drizzle-orm";
import { Router, type IRouter } from "express";
import {
  db,
  driverProfilesTable,
  packagesTable,
  routeStopsTable,
  routesTable,
  transactionsTable,
} from "@workspace/db";
import {
  CompleteRouteBody,
  CompleteRouteParams,
  CompleteRouteResponse,
  GetRouteParams,
  GetRouteResponse,
  ListRoutesResponse,
  OptimizeRouteBody,
  OptimizeRouteResponse,
  StartRouteParams,
  StartRouteResponse,
  UpdateRouteStopBody,
  UpdateRouteStopParams,
  UpdateRouteStopResponse,
} from "@workspace/api-zod";
import { authenticatedUserId, requireAuth } from "../middlewares/requireAuth";
import { optimizeByGeographicDistance } from "../lib/route-optimizer";

const router: IRouter = Router();
router.use(requireAuth);

function dateInFortaleza(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Fortaleza",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function serializePackage(item: typeof packagesTable.$inferSelect) {
  return {
    id: item.id,
    trackingCode: item.trackingCode,
    recipient: item.recipient,
    address: item.address,
    district: item.district,
    city: item.city,
    carrier: item.carrier,
    latitude: item.latitude,
    longitude: item.longitude,
    status: item.status,
    isDemo: item.isDemo,
    createdAt: item.createdAt.toISOString(),
  };
}

function serializeStop(
  stop: typeof routeStopsTable.$inferSelect,
  item: typeof packagesTable.$inferSelect,
) {
  return {
    id: stop.id,
    position: stop.position,
    status: stop.status,
    failureReason: stop.failureReason,
    completedAt: stop.completedAt?.toISOString() ?? null,
    package: serializePackage(item),
  };
}

function serializeRoute(
  route: typeof routesTable.$inferSelect,
  stops: ReturnType<typeof serializeStop>[],
) {
  return {
    id: route.id,
    profile: route.profile,
    status: route.status,
    originAddress: route.originAddress,
    originLat: route.originLat,
    originLng: route.originLng,
    plannedDistanceKm: route.plannedDistanceKm,
    actualDistanceKm: route.actualDistanceKm,
    createdAt: route.createdAt.toISOString(),
    startedAt: route.startedAt?.toISOString() ?? null,
    completedAt: route.completedAt?.toISOString() ?? null,
    stops,
  };
}

async function loadRoute(userId: string, routeId: number) {
  const [route] = await db
    .select()
    .from(routesTable)
    .where(
      and(
        eq(routesTable.id, routeId),
        eq(routesTable.clerkUserId, userId),
      ),
    )
    .limit(1);
  if (!route) return null;

  const rows = await db
    .select({ stop: routeStopsTable, item: packagesTable })
    .from(routeStopsTable)
    .innerJoin(packagesTable, eq(routeStopsTable.packageId, packagesTable.id))
    .where(
      and(
        eq(routeStopsTable.routeId, routeId),
        eq(packagesTable.clerkUserId, userId),
      ),
    )
    .orderBy(asc(routeStopsTable.position));
  return serializeRoute(
    route,
    rows.map(({ stop, item }) => serializeStop(stop, item)),
  );
}

router.get("/routes", async (req, res): Promise<void> => {
  const userId = authenticatedUserId(req);
  const rows = await db
    .select()
    .from(routesTable)
    .where(eq(routesTable.clerkUserId, userId))
    .orderBy(desc(routesTable.createdAt))
    .limit(50);

  const routes = await Promise.all(
    rows.map(async (route) => {
      const data = await loadRoute(userId, route.id);
      return data;
    }),
  );
  res.json(ListRoutesResponse.parse(routes.filter(Boolean)));
});

router.post("/routes/optimize", async (req, res): Promise<void> => {
  const parsed = OptimizeRouteBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const userId = authenticatedUserId(req);
  const packageIds = [...new Set(parsed.data.packageIds)];
  const packages = await db
    .select()
    .from(packagesTable)
    .where(
      and(
        eq(packagesTable.clerkUserId, userId),
        inArray(packagesTable.id, packageIds),
        eq(packagesTable.status, "pending"),
      ),
    );

  if (packages.length !== packageIds.length) {
    res.status(400).json({ error: "Some selected packages are missing or are not pending" });
    return;
  }
  if (packages.some((item) => item.latitude == null || item.longitude == null)) {
    res.status(400).json({ error: "Every selected package needs map coordinates before route planning" });
    return;
  }
  const alreadyAssigned = await db
    .select({ packageId: routeStopsTable.packageId })
    .from(routeStopsTable)
    .innerJoin(routesTable, eq(routeStopsTable.routeId, routesTable.id))
    .where(
      and(
        eq(routesTable.clerkUserId, userId),
        inArray(routeStopsTable.packageId, packageIds),
        or(
          eq(routesTable.status, "planned"),
          eq(routesTable.status, "in_progress"),
        ),
      ),
    );
  if (alreadyAssigned.length) {
    res.status(409).json({ error: "Some packages are already assigned to an active route" });
    return;
  }

  const optimized = optimizeByGeographicDistance(
    {
      latitude: parsed.data.originLat,
      longitude: parsed.data.originLng,
    },
    packages.map((item) => ({
      ...item,
      latitude: item.latitude!,
      longitude: item.longitude!,
    })),
  );

  const [route] = await db.transaction(async (tx) => {
    const [createdRoute] = await tx
      .insert(routesTable)
      .values({
        clerkUserId: userId,
        profile: "shortest_distance",
        originAddress: parsed.data.originAddress.trim(),
        originLat: parsed.data.originLat,
        originLng: parsed.data.originLng,
        plannedDistanceKm: optimized.distanceKm,
      })
      .returning();

    await tx.insert(routeStopsTable).values(
      optimized.ordered.map((item, index) => ({
        routeId: createdRoute.id,
        packageId: item.id,
        position: index + 1,
      })),
    );
    return [createdRoute];
  });

  const result = await loadRoute(userId, route.id);
  if (!result) {
    res.status(500).json({ error: "Could not load optimized route" });
    return;
  }
  res.status(201).json(OptimizeRouteResponse.parse(result));
});

router.get("/routes/:id", async (req, res): Promise<void> => {
  const params = GetRouteParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const route = await loadRoute(authenticatedUserId(req), params.data.id);
  if (!route) {
    res.status(404).json({ error: "Route not found" });
    return;
  }
  res.json(GetRouteResponse.parse(route));
});

router.post("/routes/:id/start", async (req, res): Promise<void> => {
  const params = StartRouteParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const userId = authenticatedUserId(req);
  const routeData = await loadRoute(userId, params.data.id);
  if (!routeData) {
    res.status(404).json({ error: "Route not found" });
    return;
  }
  if (routeData.status !== "planned") {
    res.status(409).json({ error: "Only a planned route can be started" });
    return;
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(routesTable)
      .set({ status: "in_progress", startedAt: now })
      .where(
        and(
          eq(routesTable.id, params.data.id),
          eq(routesTable.clerkUserId, userId),
        ),
      );
    const ids = routeData.stops.map((stop) => stop.package.id);
    if (ids.length) {
      await tx
        .update(packagesTable)
        .set({ status: "in_route" })
        .where(
          and(
            eq(packagesTable.clerkUserId, userId),
            inArray(packagesTable.id, ids),
          ),
        );
    }
  });

  const updated = await loadRoute(userId, params.data.id);
  if (!updated) {
    res.status(500).json({ error: "Could not load started route" });
    return;
  }
  res.json(StartRouteResponse.parse(updated));
});

router.patch(
  "/routes/:id/stops/:stopId",
  async (req, res): Promise<void> => {
    const params = UpdateRouteStopParams.safeParse(req.params);
    const parsed = UpdateRouteStopBody.safeParse(req.body);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    if (
      parsed.data.status === "failed" &&
      !parsed.data.failureReason?.trim()
    ) {
      res.status(400).json({ error: "A reason is required for an unsuccessful attempt" });
      return;
    }

    const userId = authenticatedUserId(req);
    const rows = await db
      .select({ stop: routeStopsTable, item: packagesTable, route: routesTable })
      .from(routeStopsTable)
      .innerJoin(routesTable, eq(routeStopsTable.routeId, routesTable.id))
      .innerJoin(packagesTable, eq(routeStopsTable.packageId, packagesTable.id))
      .where(
        and(
          eq(routeStopsTable.id, params.data.stopId),
          eq(routeStopsTable.routeId, params.data.id),
          eq(routesTable.clerkUserId, userId),
        ),
      )
      .limit(1);
    const entry = rows[0];
    if (!entry) {
      res.status(404).json({ error: "Route or stop not found" });
      return;
    }
    if (entry.route.status !== "in_progress") {
      res.status(409).json({ error: "Start the route before updating a stop" });
      return;
    }
    if (entry.stop.status !== "pending") {
      res.status(409).json({ error: "This stop has already been completed" });
      return;
    }

    const now = new Date();
    await db.transaction(async (tx) => {
      await tx
        .update(routeStopsTable)
        .set({
          status: parsed.data.status,
          failureReason:
            parsed.data.status === "failed"
              ? parsed.data.failureReason?.trim() ?? null
              : null,
          completedAt: now,
        })
        .where(eq(routeStopsTable.id, entry.stop.id));
      await tx
        .update(packagesTable)
        .set({ status: parsed.data.status })
        .where(
          and(
            eq(packagesTable.id, entry.item.id),
            eq(packagesTable.clerkUserId, userId),
          ),
        );

      const [profile] = await tx
        .select()
        .from(driverProfilesTable)
        .where(eq(driverProfilesTable.clerkUserId, userId))
        .limit(1);
      if (
        parsed.data.status === "delivered" &&
        profile?.paymentRate &&
        profile.paymentRate > 0 &&
        ["per_delivery", "per_package"].includes(profile.paymentMode)
      ) {
        await tx
          .insert(transactionsTable)
          .values({
            clerkUserId: userId,
            routeId: entry.route.id,
            sourceKey: `route-stop-${entry.stop.id}-income`,
            type: "income",
            category: "delivery",
            amountCents: Math.round(profile.paymentRate * 100),
            description: `Pagamento registrado para pacote ${entry.item.trackingCode ?? entry.item.id}`,
            transactionDate: dateInFortaleza(now),
            isDemo: entry.item.isDemo,
          })
          .onConflictDoNothing();
      }
    });

    const updatedRows = await db
      .select({ stop: routeStopsTable, item: packagesTable })
      .from(routeStopsTable)
      .innerJoin(packagesTable, eq(routeStopsTable.packageId, packagesTable.id))
      .where(eq(routeStopsTable.id, entry.stop.id))
      .limit(1);
    const updated = updatedRows[0];
    res.json(
      UpdateRouteStopResponse.parse(
        serializeStop(updated.stop, updated.item),
      ),
    );
  },
);

router.post("/routes/:id/complete", async (req, res): Promise<void> => {
  const params = CompleteRouteParams.safeParse(req.params);
  const parsed = CompleteRouteBody.safeParse(req.body);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const userId = authenticatedUserId(req);
  const route = await loadRoute(userId, params.data.id);
  if (!route) {
    res.status(404).json({ error: "Route not found" });
    return;
  }
  if (route.status !== "in_progress") {
    res.status(409).json({ error: "Only an active route can be completed" });
    return;
  }
  if (route.stops.some((stop) => stop.status === "pending")) {
    res.status(409).json({ error: "Finish every stop before completing the route" });
    return;
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(routesTable)
      .set({
        status: "completed",
        actualDistanceKm: parsed.data.actualDistanceKm,
        completedAt: now,
      })
      .where(
        and(
          eq(routesTable.id, params.data.id),
          eq(routesTable.clerkUserId, userId),
        ),
      );

    const [profile] = await tx
      .select()
      .from(driverProfilesTable)
      .where(eq(driverProfilesTable.clerkUserId, userId))
      .limit(1);
    const deliveredCount = route.stops.filter(
      (stop) => stop.status === "delivered",
    ).length;
    if (
      profile?.paymentMode === "daily" &&
      profile.paymentRate &&
      profile.paymentRate > 0 &&
      deliveredCount > 0
    ) {
      await tx
        .insert(transactionsTable)
        .values({
          clerkUserId: userId,
          routeId: route.id,
          sourceKey: `route-${route.id}-daily-income`,
          type: "income",
          category: "daily",
          amountCents: Math.round(profile.paymentRate * 100),
          description: `Diária da rota ${route.id}`,
          transactionDate: dateInFortaleza(now),
          isDemo: route.stops.every((stop) => stop.package.isDemo),
        })
        .onConflictDoNothing();
    }
  });

  const completed = await loadRoute(userId, params.data.id);
  if (!completed) {
    res.status(500).json({ error: "Could not load completed route" });
    return;
  }
  res.json(CompleteRouteResponse.parse(completed));
});

export default router;
