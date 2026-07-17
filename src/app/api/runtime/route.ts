import { jsonNoStore } from "@/server/http";
import { getRuntimeInfo } from "@/server/providers";

export const runtime = "nodejs";

export async function GET() {
  return jsonNoStore(getRuntimeInfo());
}
