import { getAuth } from "@clerk/express";
import type { Request, RequestHandler } from "express";

const authenticatedUsers = new WeakMap<Request, string>();

export const requireAuth: RequestHandler = (req, res, next) => {
  const userId = getAuth(req).userId;
  if (!userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  authenticatedUsers.set(req, userId);
  next();
};

export function authenticatedUserId(req: Request): string {
  const userId = authenticatedUsers.get(req);
  if (!userId) {
    throw new Error("Authenticated request is missing its Clerk user ID");
  }
  return userId;
}
