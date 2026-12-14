import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { prisma } from '../utils/prisma';
import { env } from '../utils/env';
import { authenticate } from '../middleware/auth';
import { loginSchema, registerSchema } from '../validators/schemas';
import { ConflictError, UnauthorizedError } from '../utils/errors';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: { code: 'RATE_LIMITED', message: 'Too many authentication attempts. Please try again shortly.' },
  },
});

function setAuthCookie(res: any, payload: { userId: string; organizationId: string; role: string }) {
  const token = jwt.sign(payload, env.jwtSecret, { expiresIn: '7d' });
  res.cookie(env.cookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.nodeEnv === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
  return token;
}

router.post('/register', authLimiter, async (req, res, next) => {
  try {
    const data = registerSchema.parse(req.body);
    const existing = await prisma.user.findUnique({ where: { email: data.email.toLowerCase() } });
    if (existing) {
      throw new ConflictError('An account with this email already exists.');
    }

    const passwordHash = await bcrypt.hash(data.password, 10);
    const slugBase = (data.organizationName || `${data.name}-workspace`)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const orgSlug = `${slugBase}-${Date.now().toString(36)}`;

    const result = await prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: {
          name: data.organizationName || `${data.name}'s Organization`,
          slug: orgSlug,
        },
      });
      const user = await tx.user.create({
        data: {
          organizationId: org.id,
          email: data.email.toLowerCase(),
          passwordHash,
          name: data.name,
          role: data.role ?? 'PRODUCT_MANAGER',
        },
      });
      const product = await tx.product.create({
        data: {
          organizationId: org.id,
          name: 'Default Product',
          slug: 'default-product',
          description: 'Workspace created during registration.',
          isDemo: false,
        },
      });
      await tx.productMembership.create({
        data: { userId: user.id, productId: product.id, role: user.role },
      });
      return { org, user, product };
    });

    setAuthCookie(res, {
      userId: result.user.id,
      organizationId: result.org.id,
      role: result.user.role,
    });

    res.status(201).json({
      success: true,
      data: {
        user: {
          id: result.user.id,
          email: result.user.email,
          name: result.user.name,
          role: result.user.role,
          organizationId: result.org.id,
          organizationName: result.org.name,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', authLimiter, async (req, res, next) => {
  try {
    const data = loginSchema.parse(req.body);
    const user = await prisma.user.findUnique({
      where: { email: data.email.toLowerCase() },
      include: { organization: true },
    });
    if (!user) {
      throw new UnauthorizedError('Invalid email or password.');
    }
    const valid = await bcrypt.compare(data.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Invalid email or password.');
    }

    setAuthCookie(res, {
      userId: user.id,
      organizationId: user.organizationId,
      role: user.role,
    });

    res.json({
      success: true,
      data: {
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          organizationId: user.organizationId,
          organizationName: user.organization.name,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', (_req, res) => {
  res.clearCookie(env.cookieName, { path: '/' });
  res.json({ success: true, data: { loggedOut: true } });
});

router.get('/me', authenticate, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        organizationId: true,
        organization: { select: { name: true, slug: true } },
      },
    });
    res.json({
      success: true,
      data: {
        user: user
          ? {
              id: user.id,
              email: user.email,
              name: user.name,
              role: user.role,
              organizationId: user.organizationId,
              organizationName: user.organization.name,
            }
          : null,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
