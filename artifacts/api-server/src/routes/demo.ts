import { and, eq } from "drizzle-orm";
import { Router, type IRouter } from "express";
import { db, packagesTable, transactionsTable } from "@workspace/db";
import { SeedDemoDataResponse } from "@workspace/api-zod";
import { authenticatedUserId, requireAuth } from "../middlewares/requireAuth";

const router: IRouter = Router();
router.use(requireAuth);

function todayInFortaleza(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Fortaleza",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

router.post("/demo/seed", async (req, res): Promise<void> => {
  const userId = authenticatedUserId(req);
  const existing = await db
    .select({ id: packagesTable.id })
    .from(packagesTable)
    .where(
      and(
        eq(packagesTable.clerkUserId, userId),
        eq(packagesTable.isDemo, true),
      ),
    )
    .limit(1);
  if (existing.length) {
    res.json(
      SeedDemoDataResponse.parse({
        packagesAdded: 0,
        transactionsAdded: 0,
        alreadySeeded: true,
      }),
    );
    return;
  }

  const transactionDate = todayInFortaleza();
  const packages = [
    {
      trackingCode: "DEMO-FOR-001",
      address: "Av. Beira Mar, 3100",
      district: "Meireles",
      city: "Fortaleza",
      carrier: "SPX",
      latitude: -3.7233,
      longitude: -38.4852,
    },
    {
      trackingCode: "DEMO-FOR-002",
      address: "Rua Silva Jatahy, 1200",
      district: "Meireles",
      city: "Fortaleza",
      carrier: "Correios",
      latitude: -3.7261,
      longitude: -38.4932,
    },
    {
      trackingCode: "DEMO-FOR-003",
      address: "Av. Dom Luís, 500",
      district: "Aldeota",
      city: "Fortaleza",
      carrier: "Mercado Livre",
      latitude: -3.7337,
      longitude: -38.4893,
    },
    {
      trackingCode: "DEMO-FOR-004",
      address: "Rua dos Tabajaras, 325",
      district: "Praia de Iracema",
      city: "Fortaleza",
      carrier: "Amazon",
      latitude: -3.7186,
      longitude: -38.5111,
    },
    {
      trackingCode: "DEMO-FOR-005",
      address: "Av. Santos Dumont, 2500",
      district: "Aldeota",
      city: "Fortaleza",
      carrier: "Jadlog",
      latitude: -3.7404,
      longitude: -38.4921,
    },
  ];
  const transactionSeeds = [
    {
      clerkUserId: userId,
      type: "income",
      category: "delivery",
      amountCents: 18000,
      description: "Recebimento de rotas (dado fictício)",
      transactionDate,
      isDemo: true,
    },
    {
      clerkUserId: userId,
      type: "expense",
      category: "fuel",
      amountCents: 4250,
      description: "Combustível (dado fictício)",
      transactionDate,
      isDemo: true,
    },
    {
      clerkUserId: userId,
      type: "expense",
      category: "food",
      amountCents: 1800,
      description: "Alimentação (dado fictício)",
      transactionDate,
      isDemo: true,
    },
  ];

  const result = await db.transaction(async (tx) => {
    const createdPackages = await tx
      .insert(packagesTable)
      .values(
        packages.map((item) => ({
          ...item,
          clerkUserId: userId,
          status: "pending",
          isDemo: true,
        })),
      )
      .returning({ id: packagesTable.id });
    const createdTransactions = await tx
      .insert(transactionsTable)
      .values(transactionSeeds)
      .returning({ id: transactionsTable.id });
    return {
      packagesAdded: createdPackages.length,
      transactionsAdded: createdTransactions.length,
    };
  });

  res.json(
    SeedDemoDataResponse.parse({
      ...result,
      alreadySeeded: false,
    }),
  );
});

export default router;
