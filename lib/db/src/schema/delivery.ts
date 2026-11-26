import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import {
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const driverProfilesTable = pgTable("driver_profiles", {
  clerkUserId: text("clerk_user_id").primaryKey(),
  name: text("name").notNull().default(""),
  email: text("email"),
  phone: text("phone"),
  vehicleType: text("vehicle_type"),
  consumptionKmPerLiter: doublePrecision("consumption_km_per_liter"),
  fuelPricePerLiter: doublePrecision("fuel_price_per_liter"),
  additionalCostPerKm: doublePrecision("additional_cost_per_km"),
  paymentMode: text("payment_mode").notNull().default("manual"),
  paymentRate: doublePrecision("payment_rate"),
  defaultOriginAddress: text("default_origin_address"),
  defaultOriginLat: doublePrecision("default_origin_lat"),
  defaultOriginLng: doublePrecision("default_origin_lng"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const packagesTable = pgTable(
  "delivery_packages",
  {
    id: serial("id").primaryKey(),
    clerkUserId: text("clerk_user_id").notNull(),
    trackingCode: text("tracking_code"),
    recipient: text("recipient"),
    address: text("address").notNull(),
    district: text("district"),
    city: text("city").notNull(),
    carrier: text("carrier"),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    status: text("status").notNull().default("pending"),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => ({
    ownerIndex: index("delivery_packages_owner_idx").on(table.clerkUserId),
    ownerTrackingUnique: uniqueIndex("delivery_packages_owner_tracking_uq").on(
      table.clerkUserId,
      table.trackingCode,
    ),
  }),
);

export const routesTable = pgTable(
  "delivery_routes",
  {
    id: serial("id").primaryKey(),
    clerkUserId: text("clerk_user_id").notNull(),
    profile: text("profile").notNull().default("shortest_distance"),
    status: text("status").notNull().default("planned"),
    originAddress: text("origin_address").notNull(),
    originLat: doublePrecision("origin_lat").notNull(),
    originLng: doublePrecision("origin_lng").notNull(),
    plannedDistanceKm: doublePrecision("planned_distance_km").notNull(),
    actualDistanceKm: doublePrecision("actual_distance_km"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => ({
    ownerIndex: index("delivery_routes_owner_idx").on(table.clerkUserId),
  }),
);

export const routeStopsTable = pgTable(
  "delivery_route_stops",
  {
    id: serial("id").primaryKey(),
    routeId: integer("route_id")
      .notNull()
      .references(() => routesTable.id, { onDelete: "cascade" }),
    packageId: integer("package_id")
      .notNull()
      .references(() => packagesTable.id),
    position: integer("position").notNull(),
    status: text("status").notNull().default("pending"),
    failureReason: text("failure_reason"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => ({
    routeIndex: index("delivery_route_stops_route_idx").on(table.routeId),
    positionUnique: uniqueIndex("delivery_route_stops_position_uq").on(
      table.routeId,
      table.position,
    ),
    packageUnique: uniqueIndex("delivery_route_stops_package_uq").on(
      table.routeId,
      table.packageId,
    ),
  }),
);

export const transactionsTable = pgTable(
  "delivery_transactions",
  {
    id: serial("id").primaryKey(),
    clerkUserId: text("clerk_user_id").notNull(),
    routeId: integer("route_id").references(() => routesTable.id, {
      onDelete: "set null",
    }),
    sourceKey: text("source_key"),
    type: text("type").notNull(),
    category: text("category").notNull(),
    amountCents: integer("amount_cents").notNull(),
    description: text("description"),
    transactionDate: date("transaction_date", { mode: "string" }).notNull(),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => ({
    ownerDateIndex: index("delivery_transactions_owner_date_idx").on(
      table.clerkUserId,
      table.transactionDate,
    ),
    sourceUnique: uniqueIndex("delivery_transactions_source_uq").on(
      table.clerkUserId,
      table.sourceKey,
    ),
  }),
);

export const insertDriverProfileSchema = createInsertSchema(
  driverProfilesTable,
).omit({ updatedAt: true });
export const insertPackageSchema = createInsertSchema(packagesTable).omit({
  id: true,
  createdAt: true,
});
export const insertRouteSchema = createInsertSchema(routesTable).omit({
  id: true,
  createdAt: true,
  startedAt: true,
  completedAt: true,
});
export const insertRouteStopSchema = createInsertSchema(routeStopsTable).omit({
  id: true,
  completedAt: true,
});
export const insertTransactionSchema = createInsertSchema(transactionsTable).omit({
  id: true,
  createdAt: true,
});

export type DriverProfile = typeof driverProfilesTable.$inferSelect;
export type DeliveryPackage = typeof packagesTable.$inferSelect;
export type DeliveryRoute = typeof routesTable.$inferSelect;
export type DeliveryRouteStop = typeof routeStopsTable.$inferSelect;
export type DeliveryTransaction = typeof transactionsTable.$inferSelect;
export type InsertDriverProfile = z.infer<typeof insertDriverProfileSchema>;
export type InsertPackage = z.infer<typeof insertPackageSchema>;
export type InsertRoute = z.infer<typeof insertRouteSchema>;
export type InsertRouteStop = z.infer<typeof insertRouteStopSchema>;
export type InsertTransaction = z.infer<typeof insertTransactionSchema>;
