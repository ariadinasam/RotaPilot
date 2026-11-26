import { and, eq, gte, lte } from "drizzle-orm";
import { Router, type IRouter } from "express";
import {
  db,
  packagesTable,
  routeStopsTable,
  routesTable,
  transactionsTable,
} from "@workspace/db";
import {
  GetReportSummaryQueryParams,
  GetReportSummaryResponse,
} from "@workspace/api-zod";
import { authenticatedUserId, requireAuth } from "../middlewares/requireAuth";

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

router.get("/reports/summary", async (req, res): Promise<void> => {
  const parsed = GetReportSummaryQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { from, to } = parsed.data;
  if (from > to) {
    res.status(400).json({ error: "The start date must be before the end date" });
    return;
  }

  const userId = authenticatedUserId(req);
  const [packages, stops, routes, transactions] = await Promise.all([
    db
      .select()
      .from(packagesTable)
      .where(eq(packagesTable.clerkUserId, userId)),
    db
      .select({ stop: routeStopsTable, routeOwner: routesTable.clerkUserId })
      .from(routeStopsTable)
      .innerJoin(routesTable, eq(routeStopsTable.routeId, routesTable.id))
      .where(eq(routesTable.clerkUserId, userId)),
    db
      .select()
      .from(routesTable)
      .where(eq(routesTable.clerkUserId, userId)),
    db
      .select()
      .from(transactionsTable)
      .where(
        and(
          eq(transactionsTable.clerkUserId, userId),
          gte(transactionsTable.transactionDate, from),
          lte(transactionsTable.transactionDate, to),
        ),
      ),
  ]);

  const inPeriod = (date: Date) => {
    const localDate = dateInFortaleza(date);
    return localDate >= from && localDate <= to;
  };
  const createdPackages = packages.filter((item) => inPeriod(item.createdAt));
  const periodStops = stops
    .map((row) => row.stop)
    .filter((stop) => stop.completedAt && inPeriod(stop.completedAt));
  const deliveredStops = periodStops.filter(
    (stop) => stop.status === "delivered",
  );
  const failedStops = periodStops.filter((stop) => stop.status === "failed");
  const completedRoutes = routes.filter(
    (route) =>
      route.status === "completed" &&
      route.completedAt != null &&
      inPeriod(route.completedAt),
  );
  const grossIncomeCents = transactions
    .filter((transaction) => transaction.type === "income")
    .reduce((sum, transaction) => sum + transaction.amountCents, 0);
  const expenseCents = transactions
    .filter((transaction) => transaction.type === "expense")
    .reduce((sum, transaction) => sum + transaction.amountCents, 0);
  const activeDays = new Set<string>();

  for (const transaction of transactions) {
    activeDays.add(transaction.transactionDate);
  }
  for (const stop of periodStops) {
    if (stop.completedAt) activeDays.add(dateInFortaleza(stop.completedAt));
  }
  for (const route of completedRoutes) {
    if (route.completedAt) activeDays.add(dateInFortaleza(route.completedAt));
  }

  res.json(
    GetReportSummaryResponse.parse({
      from,
      to,
      packagesReceived: createdPackages.length,
      packagesDelivered: deliveredStops.length,
      packagesFailed: failedStops.length,
      packagesPending: createdPackages.filter(
        (item) => item.status === "pending" || item.status === "in_route",
      ).length,
      routesCompleted: completedRoutes.length,
      actualKilometers: Math.round(
        completedRoutes.reduce(
          (sum, route) => sum + (route.actualDistanceKm ?? 0),
          0,
        ) * 100,
      ) / 100,
      grossIncome: grossIncomeCents / 100,
      expenses: expenseCents / 100,
      netProfit: (grossIncomeCents - expenseCents) / 100,
      deliveryCount: deliveredStops.length,
      activeDays: activeDays.size,
    }),
  );
});

export default router;
