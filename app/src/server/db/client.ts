import "server-only";
import { Pool, neonConfig } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import ws from "ws";
import { env } from "../env";
import * as schema from "./schema";

// The WebSocket Pool (not the HTTP driver) is required: the pipeline holds row locks and advisory locks inside
// interactive transactions, which the HTTP driver cannot do.
neonConfig.webSocketConstructor = ws;

let instance: ReturnType<typeof make> | undefined;
function make() {
  const pool = new Pool({ connectionString: env().DATABASE_URL, max: 5 });
  return drizzle({ client: pool, schema });
}

export function db() {
  return (instance ??= make());
}

export type Db = ReturnType<typeof db>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
