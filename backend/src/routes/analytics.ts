import { Router } from 'express';
import multer from 'multer';
import { authenticate, assertProductAccess } from '../middleware/auth';
import { prisma } from '../utils/prisma';
import { BadRequestError, NotFoundError } from '../utils/errors';
import { EventColumnMapping, parseCsvBuffer, validateEventRows } from '../services/csvService';
import {
  calculateCohortAnalysis,
  calculateFunnelMetrics,
  compareUserSegments,
} from '../services/analyticsService';
import { funnelAnalyzeSchema } from '../validators/schemas';
import { recordAuditLog } from '../services/auditService';

const router = Router();
router.use(authenticate);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

router.post('/events/import', upload.single('file'), async (req, res, next) => {
  try {
    const productId = String(req.body.productId || '');
    const datasetName = String(req.body.datasetName || req.file?.originalname || 'Uploaded Events CSV');
    if (!productId) throw new BadRequestError('productId is required.');
    await assertProductAccess(req.user!, productId);
    if (!req.file) throw new BadRequestError('No CSV file uploaded.');

    let mapping: EventColumnMapping;
    try {
      mapping = JSON.parse(String(req.body.columnMapping || '{}'));
    } catch {
      throw new BadRequestError('columnMapping must be valid JSON.');
    }
    if (!mapping.userIdRef || !mapping.eventName || !mapping.timestamp) {
      throw new BadRequestError('Column mapping must include userIdRef, eventName, and timestamp.');
    }

    const { records } = parseCsvBuffer(req.file.buffer);
    const existing = await prisma.productEvent.findMany({
      where: { productId },
      select: { externalId: true, userIdRef: true, eventName: true, timestamp: true },
    });
    const existingKeys = new Set(
      existing.map((e) =>
        e.externalId ? `ext::${e.externalId}` : `${e.userIdRef}::${e.eventName}::${e.timestamp.toISOString()}`
      )
    );

    const { validRows, errors, duplicateCount } = validateEventRows(records, mapping, existingKeys);
    const uniqueRows = validRows.filter((r) => !r.isDuplicate);

    const dataset = await prisma.dataset.create({
      data: {
        productId,
        uploadedById: req.user!.id,
        name: datasetName,
        type: 'EVENTS',
        status: 'PROCESSING',
        fileName: req.file.originalname,
        rowCount: records.length,
        validCount: uniqueRows.length,
        duplicateCount,
        errorCount: errors.length,
        progress: 40,
        validationErrors: errors.slice(0, 50) as any,
        columnMapping: mapping as any,
        isSynthetic: false,
      },
    });

    if (uniqueRows.length > 0) {
      await prisma.productEvent.createMany({
        data: uniqueRows.map((r) => ({
          productId,
          datasetId: dataset.id,
          externalId: r.externalId,
          userIdRef: r.userIdRef,
          eventName: r.eventName,
          timestamp: r.timestamp,
          sessionId: r.sessionId,
          productArea: r.productArea,
          deviceType: r.deviceType,
          isSynthetic: false,
        })),
      });
    }

    const completed = await prisma.dataset.update({
      where: { id: dataset.id },
      data: { status: 'COMPLETED', progress: 100 },
    });

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      productId,
      userId: req.user!.id,
      action: 'IMPORT_EVENTS_CSV',
      entityType: 'Dataset',
      entityId: dataset.id,
      details: { insertedCount: uniqueRows.length, duplicateCount, errorCount: errors.length },
    });

    res.status(201).json({
      success: true,
      data: {
        dataset: completed,
        insertedCount: uniqueRows.length,
        duplicateCount,
        errorCount: errors.length,
        validationErrors: errors.slice(0, 50),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/analytics/events', async (req, res, next) => {
  try {
    const productId = String(req.query.productId || '');
    if (!productId) throw new BadRequestError('productId is required.');
    await assertProductAccess(req.user!, productId);

    const startDate = req.query.startDate ? new Date(String(req.query.startDate)) : undefined;
    const endDate = req.query.endDate ? new Date(String(req.query.endDate)) : undefined;
    const eventName = req.query.eventName ? String(req.query.eventName) : undefined;

    const events = await prisma.productEvent.findMany({
      where: {
        productId,
        ...(eventName ? { eventName } : {}),
        ...(startDate || endDate
          ? {
              timestamp: {
                ...(startDate ? { gte: startDate } : {}),
                ...(endDate ? { lte: endDate } : {}),
              },
            }
          : {}),
      },
      orderBy: { timestamp: 'asc' },
    });

    const uniqueUsers = new Set(events.map((e) => e.userIdRef)).size;
    const byEvent = new Map<string, { eventName: string; count: number; users: Set<string> }>();
    const byDay = new Map<string, { date: string; count: number; users: Set<string> }>();
    const byArea = new Map<string, number>();

    for (const ev of events) {
      const evStat = byEvent.get(ev.eventName) ?? { eventName: ev.eventName, count: 0, users: new Set() };
      evStat.count++;
      evStat.users.add(ev.userIdRef);
      byEvent.set(ev.eventName, evStat);

      const day = ev.timestamp.toISOString().slice(0, 10);
      const dayStat = byDay.get(day) ?? { date: day, count: 0, users: new Set() };
      dayStat.count++;
      dayStat.users.add(ev.userIdRef);
      byDay.set(day, dayStat);

      const area = ev.productArea || 'Unassigned';
      byArea.set(area, (byArea.get(area) ?? 0) + 1);
    }

    res.json({
      success: true,
      data: {
        totalEvents: events.length,
        uniqueUsers,
        avgEventsPerUser: uniqueUsers > 0 ? Number((events.length / uniqueUsers).toFixed(2)) : 0,
        eventSummary: Array.from(byEvent.values())
          .map((e) => ({
            eventName: e.eventName,
            volume: e.count,
            uniqueUsers: e.users.size,
            avgFrequencyPerUser: e.users.size > 0 ? Number((e.count / e.users.size).toFixed(2)) : 0,
          }))
          .sort((a, b) => b.volume - a.volume),
        dailyTrend: Array.from(byDay.values()).map((d) => ({
          date: d.date,
          volume: d.count,
          uniqueUsers: d.users.size,
        })),
        areaDistribution: Array.from(byArea.entries())
          .map(([area, count]) => ({ area, count }))
          .sort((a, b) => b.count - a.count),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/analytics/funnels', async (req, res, next) => {
  try {
    const productId = String(req.query.productId || '');
    if (!productId) throw new BadRequestError('productId is required.');
    await assertProductAccess(req.user!, productId);

    const funnels = await prisma.funnelDefinition.findMany({
      where: { productId },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, data: funnels });
  } catch (err) {
    next(err);
  }
});

router.post('/analytics/funnels', async (req, res, next) => {
  try {
    const data = funnelAnalyzeSchema.parse(req.body);
    await assertProductAccess(req.user!, data.productId);

    const startDate = data.startDate ? new Date(data.startDate) : undefined;
    const endDate = data.endDate ? new Date(data.endDate) : undefined;

    const events = await prisma.productEvent.findMany({
      where: {
        productId: data.productId,
        ...(startDate || endDate
          ? {
              timestamp: {
                ...(startDate ? { gte: startDate } : {}),
                ...(endDate ? { lte: endDate } : {}),
              },
            }
          : {}),
      },
      select: { userIdRef: true, eventName: true, timestamp: true, productArea: true, deviceType: true },
    });

    const primaryResult = calculateFunnelMetrics(events, data.steps, data.conversionWindowHours);
    const segmentComparison = compareUserSegments(events, data.steps, data.conversionWindowHours);

    let comparisonResult = null;
    if (data.compareStartDate && data.compareEndDate) {
      const compEvents = await prisma.productEvent.findMany({
        where: {
          productId: data.productId,
          timestamp: {
            gte: new Date(data.compareStartDate),
            lte: new Date(data.compareEndDate),
          },
        },
        select: { userIdRef: true, eventName: true, timestamp: true, productArea: true, deviceType: true },
      });
      comparisonResult = calculateFunnelMetrics(compEvents, data.steps, data.conversionWindowHours);
    }

    let savedFunnel = null;
    if (data.saveDefinition) {
      savedFunnel = await prisma.funnelDefinition.create({
        data: {
          productId: data.productId,
          createdById: req.user!.id,
          name: data.name || `Custom Funnel (${data.steps.length} steps)`,
          steps: data.steps,
          conversionWindowHours: data.conversionWindowHours,
        },
      });
    }

    res.json({
      success: true,
      data: {
        funnel: primaryResult,
        comparison: comparisonResult,
        segmentComparison,
        savedFunnel,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/analytics/funnels/:id', async (req, res, next) => {
  try {
    const def = await prisma.funnelDefinition.findUnique({ where: { id: req.params.id } });
    if (!def) throw new NotFoundError('Funnel definition not found.');
    await assertProductAccess(req.user!, def.productId);

    const events = await prisma.productEvent.findMany({
      where: { productId: def.productId },
      select: { userIdRef: true, eventName: true, timestamp: true, productArea: true, deviceType: true },
    });

    const result = calculateFunnelMetrics(events, def.steps, def.conversionWindowHours);
    res.json({ success: true, data: { definition: def, funnel: result } });
  } catch (err) {
    next(err);
  }
});

router.get('/analytics/cohorts', async (req, res, next) => {
  try {
    const productId = String(req.query.productId || '');
    if (!productId) throw new BadRequestError('productId is required.');
    await assertProductAccess(req.user!, productId);

    const events = await prisma.productEvent.findMany({
      where: { productId },
      select: { userIdRef: true, eventName: true, timestamp: true, productArea: true, deviceType: true },
    });

    const cohorts = calculateCohortAnalysis(events, 6);
    res.json({ success: true, data: cohorts });
  } catch (err) {
    next(err);
  }
});

export default router;
