import http from 'node:http';

/**
 * HTTP listener for local dev or cluster-internal use when ingress/nginx terminates
 * public HTTPS. Do not expose this port directly to the Internet without TLS in front.
 *
 * @param {import('express').Express} app
 * @returns {import('node:http').Server}
 */
export function createCleartextHttpServer(app) {
  return http.createServer(app);
}
