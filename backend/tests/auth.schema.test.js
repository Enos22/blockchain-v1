import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { loginSchema, refreshSchema } from "../schemas/auth.schema.js";
describe("loginSchema", () => {
  describe("phone normalization & validation", () => {
    it("accepts standard 12-digit 2547... numbers", () => {
      const result = loginSchema.safeParse({
        phone: "254712345678",
        name: "Enos",
      });
      assert.equal(result.success, true);
      assert.equal(result.data.phone, "254712345678");
    });

    it("accepts standard 12-digit 2541... numbers", () => {
      const result = loginSchema.safeParse({
        phone: "254110123456",
        name: "Enos",
      });
      assert.equal(result.success, true);
      assert.equal(result.data.phone, "254110123456");
    });

    it("converts local 07... and 01... formats to 254...", () => {
      const safaricom = loginSchema.safeParse({
        phone: "0712345678",
        name: "Enos",
      });
      const airtel = loginSchema.safeParse({
        phone: "0110123456",
        name: "Enos",
      });

      assert.equal(safaricom.success, true);
      assert.equal(safaricom.data.phone, "254712345678");
      assert.equal(airtel.success, true);
      assert.equal(airtel.data.phone, "254110123456");
    });

    it("strips leading + from +254... numbers", () => {
      const result = loginSchema.safeParse({
        phone: "+254712345678",
        name: "Enos",
      });
      assert.equal(result.success, true);
      assert.equal(result.data.phone, "254712345678");
    });

    it("prepends 254 to 9-digit numbers starting with 7 or 1", () => {
      const result = loginSchema.safeParse({
        phone: "712345678",
        name: "Enos",
      });
      assert.equal(result.success, true);
      assert.equal(result.data.phone, "254712345678");
    });

    it("strips spaces, dashes, and parentheses before normalizing", () => {
      const result = loginSchema.safeParse({
        phone: " +254 (712) 345-678 ",
        name: "Enos",
      });
      assert.equal(result.success, true);
      assert.equal(result.data.phone, "254712345678");
    });

    it("rejects invalid Kenyan prefixes (e.g., 08..., 2545...)", () => {
      const invalidLocal = loginSchema.safeParse({
        phone: "0812345678",
        name: "Enos",
      });
      const invalidIntl = loginSchema.safeParse({
        phone: "254512345678",
        name: "Enos",
      });

      assert.equal(invalidLocal.success, false);
      assert.equal(invalidIntl.success, false);
    });

    it("rejects numbers that are too short, too long, or contain letters", () => {
      assert.equal(
        loginSchema.safeParse({ phone: "0712345", name: "Enos" }).success,
        false
      );
      assert.equal(
        loginSchema.safeParse({ phone: "071234567899", name: "Enos" }).success,
        false
      );
      assert.equal(
        loginSchema.safeParse({ phone: "071234567a", name: "Enos" }).success,
        false
      );
    });
  });

  describe("name validation", () => {
    it("trims whitespace and accepts names between 2 and 30 chars", () => {
      const result = loginSchema.safeParse({
        phone: "0712345678",
        name: "  Enos Kiprop  ",
      });
      assert.equal(result.success, true);
      assert.equal(result.data.name, "Enos Kiprop");
    });

    it("rejects names shorter than 2 characters or whitespace-only", () => {
      assert.equal(
        loginSchema.safeParse({ phone: "0712345678", name: "A" }).success,
        false
      );
      assert.equal(
        loginSchema.safeParse({ phone: "0712345678", name: "   " }).success,
        false
      );
    });

    it("rejects names longer than 30 characters", () => {
      assert.equal(
        loginSchema.safeParse({
          phone: "0712345678",
          name: "A".repeat(31),
        }).success,
        false
      );
    });
  });
});

describe("refreshSchema", () => {
  it("accepts refresh tokens with 10 or more characters", () => {
    const result = refreshSchema.safeParse({ refresh: "abcdefghij" });
    assert.equal(result.success, true);
  });

  it("rejects refresh tokens shorter than 10 characters or missing", () => {
    assert.equal(refreshSchema.safeParse({ refresh: "short" }).success, false);
    assert.equal(refreshSchema.safeParse({}).success, false);
  });
});
