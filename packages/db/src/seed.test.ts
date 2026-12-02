import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { withTestDb } from "../test/setup";
import { membership, user } from "./schema";
import { bootstrapAdmin, seedUser } from "./seed";

describe("bootstrapAdmin", () => {
  it("creates an admin with a personal workspace, normalising the email", () =>
    withTestDb(async (db) => {
      const { id } = await bootstrapAdmin(db, "  Admin@Fend.TEST ");
      const [row] = await db.select().from(user).where(eq(user.id, id));
      expect(row!.email).toBe("admin@fend.test");
      expect(row!.role).toBe("admin");
      const members = await db.select().from(membership).where(eq(membership.userId, id));
      expect(members).toHaveLength(1);
      expect(members[0]!.role).toBe("owner");
    }));

  it("is idempotent and promotes an existing user without a second workspace", () =>
    withTestDb(async (db) => {
      const existing = await seedUser(db, { email: "anna@fend.test" });
      const a = await bootstrapAdmin(db, "Anna@fend.test");
      const b = await bootstrapAdmin(db, "anna@fend.test");
      expect(a.id).toBe(existing.id);
      expect(b.id).toBe(existing.id);
      const rows = await db.select().from(user);
      expect(rows).toHaveLength(1);
      expect(rows[0]!.role).toBe("admin");
      const members = await db.select().from(membership).where(eq(membership.userId, existing.id));
      expect(members).toHaveLength(1);
    }));
});
