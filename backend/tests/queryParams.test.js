import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseAllowedSortColumn,
  parseCommaSeparatedQueryString,
  parseOptionalQueryBoolean,
  parseOptionalQueryString,
  parseDataManagementRowQuery,
  parseCountryRcMappingListQuery,
  parseMasterListQuery,
  parseUserListQuery,
} from '../utils/queryParams.js';

test('parseOptionalQueryString rejects objects', () => {
  assert.equal(parseOptionalQueryString({ evil: true }), undefined);
  assert.equal(parseOptionalQueryString(['a']), undefined);
  assert.equal(parseOptionalQueryString('  hello  '), 'hello');
});

test('parseOptionalQueryBoolean accepts string flags only', () => {
  assert.equal(parseOptionalQueryBoolean('1'), true);
  assert.equal(parseOptionalQueryBoolean('false'), false);
  assert.equal(parseOptionalQueryBoolean({}), undefined);
});

test('parseDataManagementRowQuery drops non-string search', () => {
  const q = parseDataManagementRowQuery({ search: { $gt: '' }, sortDir: 'desc' });
  assert.equal(q.search, undefined);
  assert.equal(q.sortDir, 'desc');
});

test('parseCommaSeparatedQueryString rejects non-strings', () => {
  assert.equal(parseCommaSeparatedQueryString(['a', 'b']), undefined);
  assert.deepEqual(parseCommaSeparatedQueryString(' WSC Code , Model '), ['WSC Code', 'Model']);
});

test('parseAllowedSortColumn allowlists column names', () => {
  const allowed = ['id', 'created_at'];
  assert.equal(parseAllowedSortColumn('id', allowed), 'id');
  assert.equal(parseAllowedSortColumn('evil;drop', allowed), undefined);
  assert.equal(parseAllowedSortColumn({ x: 1 }, allowed), undefined);
});

test('parseMasterListQuery coerces query object fields', () => {
  const q = parseMasterListQuery({ isActive: 'true', search: '  acme  ' });
  assert.equal(q.isActive, true);
  assert.equal(q.search, 'acme');
  assert.equal(parseMasterListQuery({ search: ['x'] }).search, undefined);
});

test('parseUserListQuery coerces list filters', () => {
  const q = parseUserListQuery({ isActive: 'true', roleId: '12', search: '  bob  ' });
  assert.equal(q.isActive, true);
  assert.equal(q.roleId, 12);
  assert.equal(q.search, 'bob');
  assert.equal(parseUserListQuery({ search: ['x'], roleId: 'abc' }).search, undefined);
  assert.equal(parseUserListQuery({ roleId: 'abc' }).roleId, undefined);
});

test('parseCountryRcMappingListQuery drops non-string search and invalid sort', () => {
  const q = parseCountryRcMappingListQuery({
    search: { $gt: '' },
    sortBy: 'evil;drop',
    sortOrder: 'desc',
  });
  assert.equal(q.search, undefined);
  assert.equal(q.sortBy, undefined);
  assert.equal(q.sortOrder, 'desc');
});
