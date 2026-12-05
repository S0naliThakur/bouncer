import { json } from "@/server/http";
import { session } from "@/server/session";

export async function POST() {
  (await session()).destroy();
  return json({ ok: true });
}
