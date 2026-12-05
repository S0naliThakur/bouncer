import { json } from "@/server/http";
import { stats } from "@/server/queries";

export async function GET() {
  return json(await stats());
}
