import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { membership, user, workspace } from "../src/schema";
import { seedUser } from "../src/seed";
import { withTestDb } from "./setup";

describe("schema", () => {
  it("rejects the same email in different case", () =>
    withTestDb(async (db) => {
      await seedUser(db, { email: "Anna@Example.at" });
      await expect(seedUser(db, { email: "anna@example.AT" })).rejects.toThrow();
    }));

  it("cascades memberships when a user is deleted", () =>
    withTestDb(async (db) => {
      const { id } = await seedUser(db, { email: "anna@example.at" });
      const [ws] = await db.insert(workspace).values({ name: "Persönlich", kind: "personal" }).returning();
      await db.insert(membership).values({ workspaceId: ws!.id, userId: id, role: "owner" });
      await db.delete(user).where(eq(user.id, id));
      expect(await db.select().from(membership)).toHaveLength(0);
    }));
});
