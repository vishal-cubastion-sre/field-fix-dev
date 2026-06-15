import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { findLatestBlobMatching } from '../services/d2s/D2sBlobStorageService.js';

describe('D2sBlobStorageService helpers', () => {
  it('findLatestBlobMatching picks newest by lastModified', () => {
    const blobs = [
      { name: 'd2s/FFP_KPI_Data_20260101000000.xlsx', lastModified: new Date('2026-01-01'), size: 1 },
      { name: 'd2s/FFP_KPI_Data_20260528153327.xlsx', lastModified: new Date('2026-05-29'), size: 2 },
      { name: 'd2s/d2s-old/foo.xlsx', lastModified: new Date('2026-06-01'), size: 3 },
    ];
    const latest = findLatestBlobMatching(blobs, /FFP_KPI_Data_\d+\.xlsx$/i);
    assert.equal(latest?.name, 'd2s/FFP_KPI_Data_20260528153327.xlsx');
  });
});
