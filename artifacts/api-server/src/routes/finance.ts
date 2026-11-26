import { and, desc, eq } from "drizzle-orm";
import { Router, type IRouter } from "express";
import { db, transactionsTable } from "@workspace/db";
import {
  CreateTransactionBody,
  CreateTransactionResponse,
  DeleteTransactionParams,
  ListTransactionsResponse,
} from "@workspace/api-zod";
import { authenticatedUserId, requireAuth } from "../middlewares/requireAuth";

const router: IRouter = Router();
router.use(requireAuth);

function serializeTransaction(
  transaction: typeof transactionsTable.$inferSelect,
) {
  return {
    id: transaction.id,
    type: transaction.type,
    category: transaction.category,
    amount: transaction.amountCents / 100,
    description: transaction.description,
    transactionDate: transaction.transactionDate,
    isDemo: transaction.isDemo,
    createdAt: transaction.createdAt.toISOString(),
  };
}

router.get("/transactions", async (req, res): Promise<void> => {
  const userId = authenticatedUserId(req);
  const rows = await db
    .select()
    .from(transactionsTable)
    .where(eq(transactionsTable.clerkUserId, userId))
    .orderBy(desc(transactionsTable.transactionDate), desc(transactionsTable.id))
    .limit(500);
  res.json(ListTransactionsResponse.parse(rows.map(serializeTransaction)));
});

router.post("/transactions", async (req, res): Promise<void> => {
  const parsed = CreateTransactionBody.safeParse(req.body);
  if (!parsed.success) {
    req.log.warn({ errors: parsed.error.message }, "Invalid financial entry");
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const amountCents = Math.round(parsed.data.amount * 100);
  if (amountCents < 1) {
    res.status(400).json({ error: "Amount must be at least one cent" });
    return;
  }

  const [transaction] = await db
    .insert(transactionsTable)
    .values({
      clerkUserId: authenticatedUserId(req),
      type: parsed.data.type,
      category: parsed.data.category,
      amountCents,
      description: parsed.data.description?.trim() || null,
      transactionDate: parsed.data.transactionDate,
    })
    .returning();
  res
    .status(201)
    .json(CreateTransactionResponse.parse(serializeTransaction(transaction)));
});

router.delete("/transactions/:id", async (req, res): Promise<void> => {
  const params = DeleteTransactionParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [transaction] = await db
    .delete(transactionsTable)
    .where(
      and(
        eq(transactionsTable.id, params.data.id),
        eq(transactionsTable.clerkUserId, authenticatedUserId(req)),
      ),
    )
    .returning({ id: transactionsTable.id });
  if (!transaction) {
    res.status(404).json({ error: "Transaction not found" });
    return;
  }
  res.sendStatus(204);
});

export default router;
