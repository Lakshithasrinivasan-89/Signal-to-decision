import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './utils/env';
import { errorHandler } from './middleware/errorHandler';
import authRoutes from './routes/auth';
import productRoutes from './routes/products';
import feedbackRoutes from './routes/feedback';
import analyticsRoutes from './routes/analytics';
import problemRoutes from './routes/problems';
import featureRoutes from './routes/features';
import prioritizationRoutes from './routes/prioritization';
import decisionRoutes from './routes/decisions';
import experimentRoutes from './routes/experiments';
import datasetRoutes from './routes/datasets';
import recommendationRoutes from './routes/recommendations';

export function createApp() {
  const app = express();

  app.use(helmet({ crossOriginResourcePolicy: false }));
  app.use(
    cors({
      origin: env.frontendUrl,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '5mb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    res.json({ success: true, data: { status: 'ok', service: 'signal-to-decision-backend' } });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/products', productRoutes);
  app.use('/api/feedback', feedbackRoutes);
  app.use('/api', analyticsRoutes); // /api/events/import, /api/analytics/*
  app.use('/api/problems', problemRoutes);
  app.use('/api/features', featureRoutes);
  app.use('/api/prioritization', prioritizationRoutes);
  app.use('/api/decisions', decisionRoutes);
  app.use('/api/experiments', experimentRoutes);
  app.use('/api', recommendationRoutes); // /api/recommendations/*, /api/notifications/*
  app.use('/api', datasetRoutes); // /api/datasets/*, /api/audit, /api/search, /api/ai/insight

  app.use((_req, res) => {
    res.status(404).json({
      success: false,
      error: { code: 'NOT_FOUND', message: 'API route not found.' },
    });
  });

  app.use(errorHandler);
  return app;
}
