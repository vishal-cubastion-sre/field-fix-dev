import test from 'node:test';
import assert from 'node:assert/strict';

import {
  parseXmlOrThrow,
  parseVinListRequest,
  buildErrorXml,
} from '../services/falconMock/xmlContract.js';
import { buildFieldFixPortalBatchCsv } from '../services/falconMock/sampleData.js';

test('parseVinListRequest validates required fields', () => {
  const xml = `
    <VinListRequest>
      <ApplicationArea>
        <Sender>
          <Task>FALCON</Task>
          <LogicalId>FFP</LogicalId>
          <ReferenceId>REQ-1</ReferenceId>
        </Sender>
        <InterfaceNumber>FALCON-FFP-VinList</InterfaceNumber>
        <CreationDateTime>2026-04-22T00:00:00Z</CreationDateTime>
      </ApplicationArea>
      <DataArea>
        <VinListRequest>
          <Wsccode>R10571</Wsccode>
          <VIN>MEC2412BBGP027174</VIN>
          <VIN>JL6BNK1A6HK001982</VIN>
        </VinListRequest>
      </DataArea>
    </VinListRequest>
  `;
  const obj = parseXmlOrThrow(xml);
  const parsed = parseVinListRequest(obj);
  assert.equal(parsed.wsccode, 'R10571');
  assert.equal(parsed.vins.length, 2);
});

test('buildErrorXml returns deterministic xml wrapper', () => {
  const xml = buildErrorXml({
    interfaceNumber: 'FALCON-FFP-VinList',
    referenceId: 'REQ-1',
    code: 'VALIDATION_ERROR',
    message: 'Task cannot be null.',
  });
  assert.match(xml, /<ErrorResponse>/);
  assert.match(xml, /<InterfaceNumber>FALCON-FFP-VinList<\/InterfaceNumber>/);
  assert.match(xml, /<ReferenceId>REQ-1<\/ReferenceId>/);
  assert.match(xml, /<Code>VALIDATION_ERROR<\/Code>/);
});

test('FieldFixPortal batch CSV has required header columns', () => {
  const csv = buildFieldFixPortalBatchCsv({ dateYYYYMMDD: '20260422', n: '1' });
  const firstLine = csv.split('\n')[0];
  assert.equal(
    firstLine,
    'DistributorCode,DistributorName,VIN,FieldFixCode,ClaimNumber,OverallClaimStatus'
  );
});

