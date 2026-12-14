import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { UserRole } from '@prisma/client';
import { env } from '../utils/env';
import { prisma } from '../utils/prisma';
import { ForbiddenError, NotFoundError, UnauthorizedError } from '../utils/errors';

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  organizationId: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

interface JwtPayload {
  userId: string;
  organizationId: string;
  role: UserRole;
}

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const cookieToken = req.cookies?.[env.cookieName] as string | undefined;
    const authHeader = req.headers.authorization;
    const bearerToken =
      authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;

    const token = cookieToken || bearerToken;
    if (!token) {
      throw new UnauthorizedError('Authentication required');
    }

    let decoded: JwtPayload;
    try {
      decoded = jwt.verify(token, env.jwtSecret) as JwtPayload;
    } catch {
      throw new UnauthorizedError('Invalid or expired session token');
    }

    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        organizationId: true,
      },
    });

    if (!user) {
      throw new UnauthorizedError('User account no longer exists');
    }

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new UnauthorizedError());
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new ForbiddenError(
          `Role '${req.user.role}' cannot perform this action. Required: ${allowedRoles.join(' or ')}.`
        )
      );
    }
    return next();
  };
}

/**
 * Verifies that the product exists, belongs to the authenticated user's organization,
 * and that the user holds a ProductMembership for that product.
 */
export async function assertProductAccess(user: AuthenticatedUser, productId: string) {
  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: { id: true, organizationId: true, name: true, isDemo: true },
  });

  if (!product) {
    throw new NotFoundError('Product not found');
  }

  if (product.organizationId !== user.organizationId) {
    throw new ForbiddenError('Cross-organization product access is prohibited');
  }

  const membership = await prisma.productMembership.findUnique({
    where: { userId_productId: { userId: user.id, productId } },
  });

  if (!membership) {
    throw new ForbiddenError('You do not have membership access to this product');
  }

  return product;
}
