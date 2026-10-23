import { setTimeout } from "node:timers/promises";
import { db } from "@karakeep/db";
import { users } from "@karakeep/db/schema";
import logger from "@karakeep/shared/logger";
import {
  driveConfigured,
  syncUserDrive,
} from "@karakeep/trpc/lib/cloud-service";

export class CloudWorker {
  private readonly controller = new AbortController();
  stop() {
    this.controller.abort();
  }
  async run() {
    while (!this.controller.signal.aborted) {
      if (driveConfigured()) {
        const accounts = await db
          .select({
            id: users.id,
            name: users.name,
            email: users.email,
            role: users.role,
          })
          .from(users);
        for (const user of accounts) {
          if (this.controller.signal.aborted) break;
          try {
            await syncUserDrive({ db, user, auth: null, req: { ip: null } });
          } catch {
            logger.warn(
              "Google Drive sync could not read a local connection. Reconnect from settings.",
            );
          }
        }
      }
      try {
        await setTimeout(5000, undefined, { signal: this.controller.signal });
      } catch {
        break;
      }
    }
  }
}
