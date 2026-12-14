import { parse } from 'csv-parse/sync';
import { FeedbackSource, SentimentLabel } from '@prisma/client';
import { BadRequestError } from '../utils/errors';

export interface CsvRowError {
  rowNumber: number;
  field: string;
  message: string;
}

export interface FeedbackColumnMapping {
  externalId?: string;
  userIdRef: string;
  text: string;
  date: string;
  source?: string;
  rating?: string;
  productArea?: string;
  sentimentLabel?: string;
}

export interface EventColumnMapping {
  externalId?: string;
  userIdRef: string;
  eventName: string;
  timestamp: string;
  sessionId?: string;
  productArea?: string;
  deviceType?: string;
}

export interface ParsedCsvPreview {
  headers: string[];
  totalRows: number;
  previewRows: Record<string, string>[];
}

export interface ValidatedFeedbackRow {
  externalId: string | null;
  userIdRef: string;
  text: string;
  date: Date;
  source: FeedbackSource;
  rating: number | null;
  productArea: string;
  sentimentLabel: SentimentLabel | null;
  dedupeKey: string;
  isDuplicate: boolean;
}

export interface ValidatedEventRow {
  externalId: string | null;
  userIdRef: string;
  eventName: string;
  timestamp: Date;
  sessionId: string;
  productArea: string | null;
  deviceType: string | null;
  dedupeKey: string;
  isDuplicate: boolean;
}

const VALID_SOURCES: Record<string, FeedbackSource> = {
  survey: 'SURVEY',
  surveys: 'SURVEY',
  app_review: 'APP_REVIEW',
  'app review': 'APP_REVIEW',
  'app reviews': 'APP_REVIEW',
  review: 'APP_REVIEW',
  support_ticket: 'SUPPORT_TICKET',
  'support ticket': 'SUPPORT_TICKET',
  'support tickets': 'SUPPORT_TICKET',
  ticket: 'SUPPORT_TICKET',
  user_interview: 'USER_INTERVIEW',
  'user interview': 'USER_INTERVIEW',
  'user interviews': 'USER_INTERVIEW',
  interview: 'USER_INTERVIEW',
  feature_request: 'FEATURE_REQUEST',
  'feature request': 'FEATURE_REQUEST',
  'feature requests': 'FEATURE_REQUEST',
};

const VALID_SENTIMENTS: Record<string, SentimentLabel> = {
  positive: 'POSITIVE',
  pos: 'POSITIVE',
  neutral: 'NEUTRAL',
  neu: 'NEUTRAL',
  negative: 'NEGATIVE',
  neg: 'NEGATIVE',
};

export function parseCsvBuffer(buffer: Buffer): { headers: string[]; records: Record<string, string>[] } {
  const raw = buffer.toString('utf-8').replace(/^\uFEFF/, '');
  if (!raw.trim()) {
    throw new BadRequestError('Uploaded CSV file is empty.');
  }

  let records: Record<string, string>[];
  try {
    records = parse(raw, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
      relax_column_count: true,
    }) as Record<string, string>[];
  } catch (err) {
    throw new BadRequestError('Invalid CSV syntax. Please verify delimiter and quoting.', {
      detail: err instanceof Error ? err.message : 'Parse error',
    });
  }

  if (records.length === 0) {
    throw new BadRequestError('CSV contains headers but zero data rows.');
  }

  const headers = Object.keys(records[0]);
  return { headers, records };
}

export function getCsvPreview(buffer: Buffer): ParsedCsvPreview {
  const { headers, records } = parseCsvBuffer(buffer);
  return {
    headers,
    totalRows: records.length,
    previewRows: records.slice(0, 10),
  };
}

export function normalizeDedupeText(userIdRef: string, text: string): string {
  return `${userIdRef.trim().toLowerCase()}::${text.trim().toLowerCase().replace(/\s+/g, ' ')}`;
}

export function validateFeedbackRows(
  records: Record<string, string>[],
  mapping: FeedbackColumnMapping,
  existingKeys: Set<string>
): { validRows: ValidatedFeedbackRow[]; errors: CsvRowError[]; duplicateCount: number } {
  const validRows: ValidatedFeedbackRow[] = [];
  const errors: CsvRowError[] = [];
  const seenKeys = new Set<string>(existingKeys);
  let duplicateCount = 0;

  records.forEach((row, idx) => {
    const rowNumber = idx + 2; // 1-indexed + header row
    const userIdRef = (row[mapping.userIdRef] ?? '').trim();
    const text = (row[mapping.text] ?? '').trim();
    const dateStr = (row[mapping.date] ?? '').trim();

    if (!userIdRef) {
      errors.push({ rowNumber, field: mapping.userIdRef, message: 'Missing user ID' });
      return;
    }
    if (!text || text.length < 3) {
      errors.push({ rowNumber, field: mapping.text, message: 'Feedback text is missing or too short' });
      return;
    }
    const parsedDate = new Date(dateStr);
    if (!dateStr || Number.isNaN(parsedDate.getTime())) {
      errors.push({ rowNumber, field: mapping.date, message: `Invalid date value: "${dateStr}"` });
      return;
    }

    let source: FeedbackSource = 'SURVEY';
    if (mapping.source && row[mapping.source]) {
      const norm = row[mapping.source].trim().toLowerCase();
      if (VALID_SOURCES[norm]) {
        source = VALID_SOURCES[norm];
      } else {
        errors.push({
          rowNumber,
          field: mapping.source,
          message: `Unsupported feedback source "${row[mapping.source]}"`,
        });
        return;
      }
    }

    let rating: number | null = null;
    if (mapping.rating && row[mapping.rating] !== undefined && row[mapping.rating].trim() !== '') {
      const parsedRating = Number(row[mapping.rating]);
      if (!Number.isInteger(parsedRating) || parsedRating < 1 || parsedRating > 5) {
        errors.push({
          rowNumber,
          field: mapping.rating,
          message: `Rating must be an integer between 1 and 5 (got "${row[mapping.rating]}")`,
        });
        return;
      }
      rating = parsedRating;
    }

    let sentimentLabel: SentimentLabel | null = null;
    if (mapping.sentimentLabel && row[mapping.sentimentLabel]?.trim()) {
      const normSent = row[mapping.sentimentLabel].trim().toLowerCase();
      if (VALID_SENTIMENTS[normSent]) {
        sentimentLabel = VALID_SENTIMENTS[normSent];
      }
    }

    const externalId = mapping.externalId ? row[mapping.externalId]?.trim() || null : null;
    const productArea = (mapping.productArea ? row[mapping.productArea]?.trim() : '') || 'General';
    const dedupeKey = normalizeDedupeText(userIdRef, text);
    const isDuplicate = seenKeys.has(dedupeKey);
    if (isDuplicate) {
      duplicateCount++;
    } else {
      seenKeys.add(dedupeKey);
    }

    validRows.push({
      externalId,
      userIdRef,
      text,
      date: parsedDate,
      source,
      rating,
      productArea,
      sentimentLabel,
      dedupeKey,
      isDuplicate,
    });
  });

  return { validRows, errors, duplicateCount };
}

export function validateEventRows(
  records: Record<string, string>[],
  mapping: EventColumnMapping,
  existingEventKeys: Set<string>
): { validRows: ValidatedEventRow[]; errors: CsvRowError[]; duplicateCount: number } {
  const validRows: ValidatedEventRow[] = [];
  const errors: CsvRowError[] = [];
  const seenKeys = new Set<string>(existingEventKeys);
  let duplicateCount = 0;

  records.forEach((row, idx) => {
    const rowNumber = idx + 2;
    const userIdRef = (row[mapping.userIdRef] ?? '').trim();
    const eventName = (row[mapping.eventName] ?? '').trim();
    const tsStr = (row[mapping.timestamp] ?? '').trim();

    if (!userIdRef) {
      errors.push({ rowNumber, field: mapping.userIdRef, message: 'Missing user ID' });
      return;
    }
    if (!eventName) {
      errors.push({ rowNumber, field: mapping.eventName, message: 'Missing event name' });
      return;
    }
    const ts = new Date(tsStr);
    if (!tsStr || Number.isNaN(ts.getTime())) {
      errors.push({ rowNumber, field: mapping.timestamp, message: `Invalid timestamp: "${tsStr}"` });
      return;
    }

    const externalId = mapping.externalId ? row[mapping.externalId]?.trim() || null : null;
    const sessionId = (mapping.sessionId ? row[mapping.sessionId]?.trim() : '') || `${userIdRef}-sess-${ts.toISOString().slice(0, 10)}`;
    const productArea = mapping.productArea ? row[mapping.productArea]?.trim() || null : null;
    const deviceType = mapping.deviceType ? row[mapping.deviceType]?.trim() || null : null;

    const dedupeKey = externalId
      ? `ext::${externalId}`
      : `${userIdRef}::${eventName}::${ts.toISOString()}`;
    const isDuplicate = seenKeys.has(dedupeKey);
    if (isDuplicate) {
      duplicateCount++;
    } else {
      seenKeys.add(dedupeKey);
    }

    validRows.push({
      externalId,
      userIdRef,
      eventName,
      timestamp: ts,
      sessionId,
      productArea,
      deviceType,
      dedupeKey,
      isDuplicate,
    });
  });

  return { validRows, errors, duplicateCount };
}
