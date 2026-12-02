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
 * On Vercel an instance is frozen between requests, and sockets left open across
 * a freeze come back dead. A small pool whose idle connections close after a
 * few seconds, plus `attachDatabasePool` (which keeps the instance alive just
 * long enough for that to happen), avoids reusing them. It is a no-op elsewhere.
 *
 * NOTE: the URI (`mongodb://host:port`) carries no database path, so we pass
 * `dbName` explicitly — otherwise Mongoose defaults to the `test` database.
 */
import { attachDatabasePool } from "@vercel/functions";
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
        maxPoolSize: 10,
        maxIdleTimeMS: 5_000,
      })
      .then((connected) => {
        attachDatabasePool(connected.connection.getClient());
        return connected;
      })
      .catch((error: unknown) => {
        globalForMongoose._mongoosePromise = undefined;
        throw error;
      });
  }
  return globalForMongoose._mongoosePromise;
}
