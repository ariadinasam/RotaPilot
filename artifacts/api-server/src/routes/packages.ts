import {
  and,
  eq,
} from "drizzle-orm";
import { Router, type IRouter } from "express";
import {
  db,
  packagesTable,
  routeStopsTable,
  routesTable,
} from "@workspace/db";
import {
  CreatePackageBody,
  CreatePackageResponse,
  DeletePackageParams,
  ImportPackagesBody,
  ImportPackagesResponse,
  ListPackagesResponse,
  UpdatePackageBody,
  UpdatePackageParams,
  UpdatePackageResponse,
} from "@workspace/api-zod";
import { authenticatedUserId, requireAuth } from "../middlewares/requireAuth";

const router: IRouter = Router();
router.use(requireAuth);

type PackageInput = {
  trackingCode?: string | null;
  recipient?: string | null;
  address: string;
  district?: string | null;
  city: string;
  carrier?: string | null;
  latitude?: number | null;
  longitude?: number | null;
};

function serializePackage(
  item: typeof packagesTable.$inferSelect,
): Record<string, unknown> {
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

function normalizePackage(input: PackageInput) {
  const trackingCode = input.trackingCode?.trim().toUpperCase() || null;
  return {
    trackingCode,
    recipient: input.recipient?.trim() || null,
    address: input.address.trim(),
    district: input.district?.trim() || null,
    city: input.city.trim(),
    carrier: input.carrier?.trim() || null,
    latitude: input.latitude ?? null,
    longitude: input.longitude ?? null,
  };
}

function duplicateKey(input: {
  trackingCode: string | null;
  address: string;
  city: string;
  district: string | null;
}) {
  if (input.trackingCode) return `tracking:${input.trackingCode}`;
  return `address:${input.address.trim().toLocaleLowerCase("pt-BR")}|${input.district?.trim().toLocaleLowerCase("pt-BR") ?? ""}|${input.city.trim().toLocaleLowerCase("pt-BR")}`;
}

async function findDuplicate(
  userId: string,
  input: ReturnType<typeof normalizePackage>,
) {
  const existing = await db
    .select({
      trackingCode: packagesTable.trackingCode,
      address: packagesTable.address,
      district: packagesTable.district,
      city: packagesTable.city,
    })
    .from(packagesTable)
    .where(eq(packagesTable.clerkUserId, userId));
  const key = duplicateKey(input);
  return existing.some((item) => duplicateKey(item) === key);
}

router.get("/packages", async (req, res): Promise<void> => {
  const userId = authenticatedUserId(req);
  const rows = await db
    .select()
    .from(packagesTable)
    .where(eq(packagesTable.clerkUserId, userId))
    .orderBy(packagesTable.createdAt);

  res.json(ListPackagesResponse.parse(rows.map(serializePackage)));
});

router.post("/packages", async (req, res): Promise<void> => {
  const parsed = CreatePackageBody.safeParse(req.body);
  if (!parsed.success) {
    req.log.warn({ errors: parsed.error.message }, "Invalid package");
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const userId = authenticatedUserId(req);
  const input = normalizePackage(parsed.data);
  if (await findDuplicate(userId, input)) {
    res.status(409).json({ error: "A package with this tracking code or address already exists" });
    return;
  }

  const [item] = await db
    .insert(packagesTable)
    .values({ clerkUserId: userId, ...input })
    .returning();
  res.status(201).json(CreatePackageResponse.parse(serializePackage(item)));
});

router.post("/packages/import", async (req, res): Promise<void> => {
  const parsed = ImportPackagesBody.safeParse(req.body);
  if (!parsed.success) {
    req.log.warn({ errors: parsed.error.message }, "Invalid package import");
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const userId = authenticatedUserId(req);
  const existing = await db
    .select({
      trackingCode: packagesTable.trackingCode,
      address: packagesTable.address,
      district: packagesTable.district,
      city: packagesTable.city,
    })
    .from(packagesTable)
    .where(eq(packagesTable.clerkUserId, userId));
  const knownKeys = new Set(existing.map(duplicateKey));
  const accepted: ReturnType<typeof normalizePackage>[] = [];
  let duplicateCount = 0;

  for (const row of parsed.data.packages as PackageInput[]) {
    const normalized = normalizePackage(row);
    const key = duplicateKey(normalized);
    if (knownKeys.has(key)) {
      duplicateCount += 1;
    } else {
      knownKeys.add(key);
      accepted.push(normalized);
    }
  }

  const created = accepted.length
    ? await db
        .insert(packagesTable)
        .values(accepted.map((item) => ({ clerkUserId: userId, ...item })))
        .returning()
    : [];

  res.json(
    ImportPackagesResponse.parse({
      createdCount: created.length,
      duplicateCount,
      packages: created.map(serializePackage),
    }),
  );
});

router.patch("/packages/:id", async (req, res): Promise<void> => {
  const params = UpdatePackageParams.safeParse(req.params);
  const parsed = UpdatePackageBody.safeParse(req.body);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const userId = authenticatedUserId(req);
  const existingRows = await db
    .select()
    .from(packagesTable)
    .where(
      and(
        eq(packagesTable.id, params.data.id),
        eq(packagesTable.clerkUserId, userId),
      ),
    )
    .limit(1);
  const current = existingRows[0];
  if (!current) {
    res.status(404).json({ error: "Package not found" });
    return;
  }

  if (
    parsed.data.status &&
    parsed.data.status !== current.status
  ) {
    res.status(409).json({ error: "Update delivery status from route execution to preserve history" });
    return;
  }

  const update = Object.fromEntries(
    Object.entries(parsed.data).filter(([, value]) => value !== undefined),
  );
  if ("trackingCode" in update || "address" in update || "city" in update) {
    const candidate = normalizePackage({
      ...current,
      ...parsed.data,
    });
    if (await findDuplicate(userId, candidate)) {
      const sameKey = duplicateKey(current);
      if (duplicateKey(candidate) !== sameKey) {
        res.status(409).json({ error: "A package with this tracking code or address already exists" });
        return;
      }
    }
  }

  const [item] = await db
    .update(packagesTable)
    .set(update)
    .where(
      and(
        eq(packagesTable.id, params.data.id),
        eq(packagesTable.clerkUserId, userId),
      ),
    )
    .returning();
  res.json(UpdatePackageResponse.parse(serializePackage(item)));
});

router.delete("/packages/:id", async (req, res): Promise<void> => {
  const params = DeletePackageParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const userId = authenticatedUserId(req);
  const [item] = await db
    .select({ id: packagesTable.id })
    .from(packagesTable)
    .where(
      and(
        eq(packagesTable.id, params.data.id),
        eq(packagesTable.clerkUserId, userId),
      ),
    )
    .limit(1);
  if (!item) {
    res.status(404).json({ error: "Package not found" });
    return;
  }

  const references = await db
    .select({ id: routeStopsTable.id })
    .from(routeStopsTable)
    .innerJoin(routesTable, eq(routeStopsTable.routeId, routesTable.id))
    .where(
      and(
        eq(routeStopsTable.packageId, item.id),
        eq(routesTable.clerkUserId, userId),
      ),
    )
    .limit(1);
  if (references.length) {
    res.status(409).json({ error: "This package has route history and cannot be deleted" });
    return;
  }

  await db
    .delete(packagesTable)
    .where(
      and(
        eq(packagesTable.id, item.id),
        eq(packagesTable.clerkUserId, userId),
      ),
    );
  res.sendStatus(204);
});

export default router;
