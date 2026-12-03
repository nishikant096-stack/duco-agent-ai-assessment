import { Prisma } from '@prisma/client';

/** True when a write failed because of a UNIQUE constraint (Postgres 23505 / Prisma P2002). */
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}
