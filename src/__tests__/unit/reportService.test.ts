import { describe, it, expect, beforeEach, vi } from 'vitest';
vi.mock('firebase/firestore', async () => await import('../test-utils/firestore-mock'));
vi.mock('@/lib/firebase', () => ({ db: {} }));

import { resetMockFirestore, setCollectionDocs } from '../test-utils/firestore-mock';
import { saveReportInfoToFirestore, saveBulkReportsToFirestore, getAllReportsFromFirestore, getRecentReportsFromFirestore, getAugustReports, buildReportPersistenceData } from '@/lib/reportService';

describe('reportService', () => {
  beforeEach(() => resetMockFirestore());

  it('saveReportInfoToFirestore stores a report that getAllReportsFromFirestore can retrieve', async () => {
    setCollectionDocs('generatedReports', []);
    await saveReportInfoToFirestore({ fileNumber: '123', guideName: 'G1', groupName: 'G', paxCount: '10', generatedBy: 'u1' });
    const reports = await getAllReportsFromFirestore();
    expect(reports.length).toBeGreaterThanOrEqual(1);
    expect(reports[0].fileNumber).toBe('123');
  });

  it('buildReportPersistenceData includes expenseItems, summed totalAmount and startDate', () => {
    const data = buildReportPersistenceData({
      id: 'r1',
      fileNumber: 'CTFI111685',
      guideName: 'INT',
      originalProgramFileName: '11 NOVIEMBRE 2026.xlsx',
      groupName: 'GUERINI LUCA MR x2 Ref. 2177864',
      paxCount: '2',
      generationDate: new Date(),
      occurrenceCount: 1,
      isDuplicateInstance: false,
      startDate: '13/11/26',
      expenseItems: [
        { date: '13/11/26', quantity: '1', detail: 'TAXI', unitPrice: 30, total: 30 },
        { date: '15/11/26', quantity: '2', detail: 'TIWANAKU', unitPrice: 100, total: 200 },
      ],
    }, 'user@example.com');

    expect(data).toMatchObject({
      fileNumber: 'CTFI111685',
      guideName: 'INT',
      generatedBy: 'user@example.com',
      totalAmount: 230,
      startDate: '13/11/26',
    });
    expect(data.expenseItems).toHaveLength(2);
  });

  it('buildReportPersistenceData stores empty detail with totalAmount 0', () => {
    const data = buildReportPersistenceData({
      id: 'r2', fileNumber: 'CTFI110498', guideName: 'INT', originalProgramFileName: 'x.xlsx',
      groupName: 'GRUPO', paxCount: '16', generationDate: new Date(), occurrenceCount: 1,
      isDuplicateInstance: false, startDate: '01/11/26', expenseItems: [],
    }, 'u1');
    expect(data.expenseItems).toEqual([]);
    expect(data.totalAmount).toBe(0);
  });

  it('buildReportPersistenceData omits undefined vobOps from persisted items', () => {
    const data = buildReportPersistenceData({
      id: 'r4', fileNumber: 'CTFI1', guideName: 'INT', originalProgramFileName: 'x.xlsx',
      groupName: 'G', paxCount: '2', generationDate: new Date(), occurrenceCount: 1,
      isDuplicateInstance: false, startDate: '13/11/26',
      expenseItems: [
        { date: '13/11/26', quantity: '1', detail: 'TAXI', unitPrice: 30, total: 30, vobOps: undefined },
        { date: '13/11/26', quantity: '1', detail: 'BUS', unitPrice: 60, total: 60, vobOps: 'OPS' },
      ],
    }, 'u1');

    expect(Object.prototype.hasOwnProperty.call(data.expenseItems?.[0], 'vobOps')).toBe(false);
    expect(data.expenseItems?.[1].vobOps).toBe('OPS');
    const walk = (value: unknown): boolean => {
      if (value === undefined) return true;
      if (Array.isArray(value)) return value.some(walk);
      if (value && typeof value === 'object') {
        return Object.values(value as Record<string, unknown>).some(walk);
      }
      return false;
    };
    expect(walk(data)).toBe(false);
  });

  it('saveReportInfoToFirestore persists expense detail and legacy docs remain readable', async () => {
    setCollectionDocs('generatedReports', [
      { id: 'legacy', data: { fileNumber: 'OLD', guideName: 'TATIANA', groupName: 'G', paxCount: '1', generatedBy: 'u', generationDate: new Date() } },
    ]);
    const report = buildReportPersistenceData({
      id: 'r3', fileNumber: 'CTFI111685', guideName: 'INT', originalProgramFileName: 'x.xlsx',
      groupName: 'G', paxCount: '2', generationDate: new Date(), occurrenceCount: 1,
      isDuplicateInstance: false, startDate: '13/11/26',
      expenseItems: [{ date: '13/11/26', quantity: '1', detail: 'TAXI', unitPrice: 30, total: 30 }],
    }, 'u1');
    await saveReportInfoToFirestore(report);
    const reports = await getAllReportsFromFirestore();
    const saved = reports.find(r => r.fileNumber === 'CTFI111685');
    expect(saved?.expenseItems?.[0].detail).toBe('TAXI');
    expect(saved?.totalAmount).toBe(30);
    expect(saved?.startDate).toBe('13/11/26');
    const legacy = reports.find(r => r.fileNumber === 'OLD');
    expect(legacy?.expenseItems).toBeUndefined();
    expect(legacy?.totalAmount).toBeUndefined();
  });

  it('saveBulkReportsToFirestore stores multiple reports', async () => {
    setCollectionDocs('generatedReports', []);
    const payload = [
      { fileNumber: '1', guideName: 'G', groupName: 'A', paxCount: '5', generatedBy: 'u' },
      { fileNumber: '2', guideName: 'G2', groupName: 'B', paxCount: '6', generatedBy: 'u' }
    ];
    await saveBulkReportsToFirestore(payload);
    const reports = await getAllReportsFromFirestore();
    expect(reports.length).toBe(2);
  });

  it('getRecentReportsFromFirestore returns reports within monthsBack range', async () => {
    // create two reports: one recent, one older than 24 months
    const now = Date.now();
    setCollectionDocs('generatedReports', [
      { id: 'r1', data: { fileNumber: 'now', guideName: 'G', groupName: 'A', paxCount: '1', generatedBy: 'u', generationDate: new Date(now) } },
      { id: 'r2', data: { fileNumber: 'old', guideName: 'G', groupName: 'B', paxCount: '2', generatedBy: 'u', generationDate: new Date(now - (1000 * 60 * 60 * 24 * 400)) } }
    ]);

    const recent = await getRecentReportsFromFirestore(12);
    expect(recent.some(r => r.fileNumber === 'now')).toBe(true);
  });

  it('getAugustReports filters by August 2024 range', async () => {
    // create reports with generationDate in August and September
    setCollectionDocs('generatedReports', [
      { id: 'a1', data: { fileNumber: 'aug', guideName: 'G', groupName: 'A', paxCount: '1', generatedBy: 'u', generationDate: new Date('2024-08-15T12:00:00Z') } },
      { id: 's1', data: { fileNumber: 'sep', guideName: 'G', groupName: 'B', paxCount: '2', generatedBy: 'u', generationDate: new Date('2024-09-02T12:00:00Z') } }
    ]);

    const august = await getAugustReports();
    expect(august.some(r => r.fileNumber === 'aug')).toBe(true);
    expect(august.every(r => r.fileNumber !== 'sep')).toBe(true);
  });
});
