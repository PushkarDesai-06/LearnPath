/**
 * Mongoose connection singleton.
 *
 * Next.js dev mode re-evaluates modules on HMR, which would otherwise open a new
 * connection on every change. We cache the connection promise on `globalThis` so
 * a single connection is reused across reloads.
 *
 * A failed connect is NOT cached: a serverless instance outlives one request, so
 * caching the rejection would fail every later request on that instance even
 * after the database is reachable again.
 *
 * NOTE: the URI (`mongodb://host:port`) carries no database path, so we pass
 * `dbName` explicitly — otherwise Mongoose defaults to the `test` database.
 */
import mongoose from "mongoose";
import { env } from "@/lib/env";

const globalForMongoose = globalThis as unknown as {
  _mongoosePromise?: Promise<typeof mongoose>;
};

export function connectMongoose(): Promise<typeof mongoose> {
  if (!globalForMongoose._mongoosePromise) {
    globalForMongoose._mongoosePromise = mongoose
      .connect(env.mongodbUri, {
        dbName: env.mongodbDb,
        serverSelectionTimeoutMS: 10_000,
      })
      .catch((error: unknown) => {
        globalForMongoose._mongoosePromise = undefined;
        throw error;
      });
  }
  return globalForMongoose._mongoosePromise;
}
