import { unauthorized } from "~/server/api.server";
import { exportBackup } from "~/server/backup.server";
import { isAdmin } from "~/server/session.server";
import type { Route } from "./+types/admin-backup";

export async function loader({ request }: Route.LoaderArgs) {
  if (!(await isAdmin(request))) return unauthorized();
  return new Response(JSON.stringify(await exportBackup()), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="db.json"',
      "Cache-Control": "no-store",
    },
  });
}
