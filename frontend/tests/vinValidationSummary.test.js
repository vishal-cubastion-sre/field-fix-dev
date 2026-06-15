import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseVinValidationState,
  normalizeVinValidationSummary,
  shouldShowVinValidationSummaryOnDetail,
  hasVinValidationSummary,
  QM_APPROVER_ROLES_FOR_VIN_VALIDATION,
} from "../src/app/lib/vinValidationSummary.js";

describe("parseVinValidationState", () => {
  it("returns undefined for missing or non-validated state", () => {
    assert.equal(parseVinValidationState(null), undefined);
    assert.equal(parseVinValidationState({ validated: false }), undefined);
    assert.equal(parseVinValidationState("bad"), undefined);
  });

  it("parses validated state with summary", () => {
    const parsed = parseVinValidationState({
      validated: true,
      invalid: ["BAD1"],
      validatedAt: "2026-06-01T00:00:00.000Z",
      summary: {
        totalEntries: 129,
        validFormatCount: 128,
        invalidFormatCount: 0,
        duplicatesMerged: 1,
      },
    });
    assert.equal(parsed?.validated, true);
    assert.deepEqual(parsed?.invalid, ["BAD1"]);
    assert.equal(parsed?.validatedAt, "2026-06-01T00:00:00.000Z");
    assert.deepEqual(parsed?.summary, {
      totalEntries: 129,
      validFormatCount: 128,
      invalidFormatCount: 0,
      duplicatesMerged: 1,
    });
  });

  it("omits summary when counts are not numeric", () => {
    const parsed = parseVinValidationState({
      validated: true,
      summary: { totalEntries: "x" },
    });
    assert.equal(parsed?.summary, undefined);
  });
});

describe("normalizeVinValidationSummary", () => {
  it("rejects partial summary objects", () => {
    assert.equal(normalizeVinValidationSummary({ totalEntries: 10 }), undefined);
  });
});

describe("shouldShowVinValidationSummaryOnDetail", () => {
  it("is true for QM approver chain roles", () => {
    for (const role of QM_APPROVER_ROLES_FOR_VIN_VALIDATION) {
      assert.equal(shouldShowVinValidationSummaryOnDetail(role), true);
    }
  });

  it("is false for other detail roles", () => {
    assert.equal(shouldShowVinValidationSummaryOnDetail("creator"), false);
    assert.equal(shouldShowVinValidationSummaryOnDetail("cshq"), false);
    assert.equal(shouldShowVinValidationSummaryOnDetail("cs_approver"), false);
    assert.equal(shouldShowVinValidationSummaryOnDetail("ro"), false);
    assert.equal(shouldShowVinValidationSummaryOnDetail("gd"), false);
  });
});

describe("hasVinValidationSummary", () => {
  it("requires a finite totalEntries", () => {
    assert.equal(hasVinValidationSummary(undefined), false);
    assert.equal(
      hasVinValidationSummary({
        totalEntries: 10,
        validFormatCount: 9,
        invalidFormatCount: 1,
        duplicatesMerged: 0,
      }),
      true,
    );
  });
});
