import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createAppServer, isCleartextHttpPermitted, isTlsTerminatedAtProxy } from '../config/createAppServer.js';

test('isTlsTerminatedAtProxy defaults true in production', () => {
  const prev = process.env.NODE_ENV;
  const prevTls = process.env.TLS_TERMINATED_AT_PROXY;
  try {
    process.env.NODE_ENV = 'production';
    delete process.env.TLS_TERMINATED_AT_PROXY;
    assert.equal(isTlsTerminatedAtProxy(), true);
    process.env.TLS_TERMINATED_AT_PROXY = 'false';
    assert.equal(isTlsTerminatedAtProxy(), false);
  } finally {
    process.env.NODE_ENV = prev;
    if (prevTls === undefined) delete process.env.TLS_TERMINATED_AT_PROXY;
    else process.env.TLS_TERMINATED_AT_PROXY = prevTls;
  }
});

test('isCleartextHttpPermitted allows dev and proxy-terminated production', () => {
  const prevNode = process.env.NODE_ENV;
  const prevTls = process.env.TLS_TERMINATED_AT_PROXY;
  try {
    process.env.NODE_ENV = 'development';
    assert.equal(isCleartextHttpPermitted(), true);
    process.env.NODE_ENV = 'production';
    process.env.TLS_TERMINATED_AT_PROXY = 'true';
    assert.equal(isCleartextHttpPermitted(), true);
    process.env.TLS_TERMINATED_AT_PROXY = 'false';
    assert.equal(isCleartextHttpPermitted(), false);
  } finally {
    process.env.NODE_ENV = prevNode;
    if (prevTls === undefined) delete process.env.TLS_TERMINATED_AT_PROXY;
    else process.env.TLS_TERMINATED_AT_PROXY = prevTls;
  }
});

test('createAppServer uses HTTP when TLS terminated at proxy', async () => {
  const prevNode = process.env.NODE_ENV;
  const prevKey = process.env.TLS_KEY_FILE;
  const prevCert = process.env.TLS_CERT_FILE;
  const prevTls = process.env.TLS_TERMINATED_AT_PROXY;
  try {
    process.env.NODE_ENV = 'development';
    delete process.env.TLS_KEY_FILE;
    delete process.env.TLS_CERT_FILE;
    process.env.TLS_TERMINATED_AT_PROXY = 'true';
    const app = express();
    const { server, protocol } = await createAppServer(app);
    assert.equal(protocol, 'http');
    assert.equal(typeof server.listen, 'function');
    server.close();
  } finally {
    process.env.NODE_ENV = prevNode;
    if (prevKey === undefined) delete process.env.TLS_KEY_FILE;
    else process.env.TLS_KEY_FILE = prevKey;
    if (prevCert === undefined) delete process.env.TLS_CERT_FILE;
    else process.env.TLS_CERT_FILE = prevCert;
    if (prevTls === undefined) delete process.env.TLS_TERMINATED_AT_PROXY;
    else process.env.TLS_TERMINATED_AT_PROXY = prevTls;
  }
});

test('createAppServer rejects cleartext in production without proxy TLS', async () => {
  const prevNode = process.env.NODE_ENV;
  const prevKey = process.env.TLS_KEY_FILE;
  const prevCert = process.env.TLS_CERT_FILE;
  const prevTls = process.env.TLS_TERMINATED_AT_PROXY;
  try {
    process.env.NODE_ENV = 'production';
    delete process.env.TLS_KEY_FILE;
    delete process.env.TLS_CERT_FILE;
    process.env.TLS_TERMINATED_AT_PROXY = 'false';
    const app = express();
    await assert.rejects(() => createAppServer(app), /Production requires TLS/);
  } finally {
    process.env.NODE_ENV = prevNode;
    if (prevKey === undefined) delete process.env.TLS_KEY_FILE;
    else process.env.TLS_KEY_FILE = prevKey;
    if (prevCert === undefined) delete process.env.TLS_CERT_FILE;
    else process.env.TLS_CERT_FILE = prevCert;
    if (prevTls === undefined) delete process.env.TLS_TERMINATED_AT_PROXY;
    else process.env.TLS_TERMINATED_AT_PROXY = prevTls;
  }
});
