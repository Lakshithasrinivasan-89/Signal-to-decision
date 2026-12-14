import { Prisma } from '@prisma/client';
import { prisma } from '../utils/prisma';

export async function recordAuditLog(params: {
  organizationId: string;
  productId?: string;
  userId: string;
  action: string;
  entityType: string;
  entityId: string;
  details?: Record<string, unknown>;
}) {
  return prisma.auditLog.create({
    data: {
      organizationId: params.organizationId,
      productId: params.productId ?? null,
      userId: params.userId,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      details: (params.details ?? {}) as Prisma.InputJsonValue,
    },
  });
}
