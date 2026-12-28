import { desc, eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { creditTransactions, users } from './schema.ts';

const INITIAL_ADMIN_EMAILS = new Set(
  [
    'sidikiekallon46@gmail.com',
    ...(process.env['ADMIN_EMAILS'] ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  ].map((s) => s.toLowerCase()),
);

export function isBootstrapAdminEmail(email: string): boolean {
  return Boolean(email) && INITIAL_ADMIN_EMAILS.has(email.toLowerCase());
}

export async function getOrCreateUser(input: {
  uid: string;
  email: string;
  displayName?: string;
  avatarUrl?: string;
}) {
  try {
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.uid, input.uid))
      .limit(1);

    if (existing[0]) {
      const updates: {
        email?: string;
        avatarUrl?: string;
        displayName?: string;
        role?: string;
        updatedAt: Date;
      } = { updatedAt: new Date() };

      if (input.email && input.email !== existing[0].email) {
        updates.email = input.email;
      }
      if (input.avatarUrl && !existing[0].avatarUrl) {
        updates.avatarUrl = input.avatarUrl;
      }
      if (input.displayName && !existing[0].displayName) {
        updates.displayName = input.displayName;
      }
      if (isBootstrapAdminEmail(input.email) && existing[0].role !== 'admin') {
        updates.role = 'admin';
      }

      const [updated] = await db
        .update(users)
        .set(updates)
        .where(eq(users.id, existing[0].id))
        .returning();
      return updated;
    }

    const role = isBootstrapAdminEmail(input.email) ? 'admin' : 'user';
    const [inserted] = await db
      .insert(users)
      .values({
        uid: input.uid,
        email: input.email,
        displayName: input.displayName?.trim() || input.email.split('@')[0] || 'Creator',
        avatarUrl: input.avatarUrl ?? '',
        role,
        planId: 'free',
        credits: 6000,
        totalCreditsUsed: 0,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: input.email,
          updatedAt: new Date(),
        },
      })
      .returning();

    if (inserted) {
      await db.insert(creditTransactions).values({
        userId: inserted.id,
        amount: 6000,
        reason: 'Starter studio credits',
        balanceAfter: inserted.credits,
      });
    }

    return inserted;
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Unable to load user account. Please try again.', { cause: error });
  }
}

export async function deductCreditsAtomic(
  userId: number,
  amount: number,
  reason: string,
  generationId?: number,
): Promise<{ ok: true; balanceAfter: number } | { ok: false; balance: number }> {
  try {
    return await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(users)
        .set({
          credits: sql`${users.credits} - ${amount}`,
          totalCreditsUsed: sql`${users.totalCreditsUsed} + ${amount}`,
          updatedAt: new Date(),
        })
        .where(sql`${users.id} = ${userId} AND ${users.credits} >= ${amount}`)
        .returning();

      if (!updated) {
        const [current] = await tx
          .select({ credits: users.credits })
          .from(users)
          .where(eq(users.id, userId))
          .limit(1);
        return { ok: false as const, balance: current?.credits ?? 0 };
      }

      await tx.insert(creditTransactions).values({
        userId,
        generationId: generationId ?? null,
        amount: -amount,
        reason,
        balanceAfter: updated.credits,
      });

      return { ok: true as const, balanceAfter: updated.credits };
    });
  } catch (error) {
    console.error('Credit deduction failed:', error);
    throw new Error('Credit processing failed. Please try again.', { cause: error });
  }
}

export async function refundCreditsAtomic(
  userId: number,
  amount: number,
  reason: string,
  generationId?: number,
): Promise<number> {
  try {
    return await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(users)
        .set({
          credits: sql`${users.credits} + ${amount}`,
          totalCreditsUsed: sql`GREATEST(0, ${users.totalCreditsUsed} - ${amount})`,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId))
        .returning();

      const balanceAfter = updated?.credits ?? 0;

      await tx.insert(creditTransactions).values({
        userId,
        generationId: generationId ?? null,
        amount,
        reason,
        balanceAfter,
      });

      return balanceAfter;
    });
  } catch (error) {
    console.error('Credit refund failed:', error);
    throw new Error('Credit refund failed.', { cause: error });
  }
}

export async function adjustUserCreditsAdmin(
  userId: number,
  delta: number,
  reason: string,
) {
  try {
    return await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(users)
        .set({
          credits: sql`GREATEST(0, ${users.credits} + ${delta})`,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId))
        .returning();

      if (!updated) {
        return null;
      }

      await tx.insert(creditTransactions).values({
        userId,
        amount: delta,
        reason,
        balanceAfter: updated.credits,
      });

      return updated;
    });
  } catch (error) {
    console.error('Admin credit adjustment failed:', error);
    throw new Error('Failed to adjust user credits.', { cause: error });
  }
}

export async function getUserTransactions(userId: number, limit = 40) {
  try {
    return await db
      .select()
      .from(creditTransactions)
      .where(eq(creditTransactions.userId, userId))
      .orderBy(desc(creditTransactions.createdAt))
      .limit(limit);
  } catch (error) {
    console.error('Failed to fetch transactions:', error);
    throw new Error('Failed to load credit history.', { cause: error });
  }
}
