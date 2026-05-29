/*
 * Phase 1 — Extract & classify CSVs.
 *
 * Handled directly inside `pipeline.js` because we need the zipPaths /
 * baseWorkdir that the orchestrator owns. This module exists only so
 * the phase registry stays uniform; it is unused at run time.
 */

export default async function phase01_extract() {
  // No-op; the orchestrator runs the extraction itself.
}
