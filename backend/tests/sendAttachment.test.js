import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertSafeAttachmentContentType,
  contentTypeForFieldFixDocumentType,
  sendFieldFixGeneratedDocumentBuffer,
} from '../utils/sendAttachment.js';

test('contentTypeForFieldFixDocumentType maps allowlisted keys only', () => {
  assert.equal(contentTypeForFieldFixDocumentType('cover_letter'), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  assert.equal(contentTypeForFieldFixDocumentType('vin_list'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  assert.equal(contentTypeForFieldFixDocumentType('unknown'), 'application/octet-stream');
});

test('assertSafeAttachmentContentType rejects HTML', () => {
  assert.throws(() => assertSafeAttachmentContentType('text/html'), /Invalid content type/);
  assert.throws(() => assertSafeAttachmentContentType('text/html; charset=utf-8'), /Invalid content type/);
});

test('assertSafeAttachmentContentType allows office MIME types', () => {
  const ct = contentTypeForFieldFixDocumentType('work_order');
  assert.equal(assertSafeAttachmentContentType(ct), ct);
});

test('sendFieldFixGeneratedDocumentBuffer rejects invalid document type', async () => {
  const res = {
    statusCode: 0,
    headers: {},
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    sendFile() {},
  };
  await assert.rejects(
    () => sendFieldFixGeneratedDocumentBuffer(res, Buffer.from('x'), 'qm_document', 'f.xlsx'),
    /Invalid document type/,
  );
});
