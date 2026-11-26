import { eq } from "drizzle-orm";
import { Router, type IRouter } from "express";
import {
  db,
  driverProfilesTable,
} from "@workspace/db";
import {
  GetProfileResponse,
  SaveProfileBody,
  SaveProfileResponse,
} from "@workspace/api-zod";
import { authenticatedUserId, requireAuth } from "../middlewares/requireAuth";

const router: IRouter = Router();
router.use(requireAuth);

function serializeProfile(profile: typeof driverProfilesTable.$inferSelect) {
  return {
    name: profile.name,
    email: profile.email,
    phone: profile.phone,
    vehicleType: profile.vehicleType,
    consumptionKmPerLiter: profile.consumptionKmPerLiter,
    fuelPricePerLiter: profile.fuelPricePerLiter,
    additionalCostPerKm: profile.additionalCostPerKm,
    paymentMode: profile.paymentMode,
    paymentRate: profile.paymentRate,
    defaultOriginAddress: profile.defaultOriginAddress,
    defaultOriginLat: profile.defaultOriginLat,
    defaultOriginLng: profile.defaultOriginLng,
    updatedAt: profile.updatedAt.toISOString(),
  };
}

router.get("/profile", async (req, res): Promise<void> => {
  const userId = authenticatedUserId(req);
  let [profile] = await db
    .select()
    .from(driverProfilesTable)
    .where(eq(driverProfilesTable.clerkUserId, userId))
    .limit(1);

  if (!profile) {
    await db
      .insert(driverProfilesTable)
      .values({ clerkUserId: userId })
      .onConflictDoNothing();
    [profile] = await db
      .select()
      .from(driverProfilesTable)
      .where(eq(driverProfilesTable.clerkUserId, userId))
      .limit(1);
  }

  if (!profile) {
    res.status(500).json({ error: "Could not load driver profile" });
    return;
  }

  res.json(GetProfileResponse.parse(serializeProfile(profile)));
});

router.put("/profile", async (req, res): Promise<void> => {
  const parsed = SaveProfileBody.safeParse(req.body);
  if (!parsed.success) {
    req.log.warn({ errors: parsed.error.message }, "Invalid profile update");
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const userId = authenticatedUserId(req);
  const [profile] = await db
    .insert(driverProfilesTable)
    .values({ clerkUserId: userId, ...parsed.data })
    .onConflictDoUpdate({
      target: driverProfilesTable.clerkUserId,
      set: { ...parsed.data, updatedAt: new Date() },
    })
    .returning();

  res.json(SaveProfileResponse.parse(serializeProfile(profile)));
});

export default router;
