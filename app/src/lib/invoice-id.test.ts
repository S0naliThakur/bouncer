import { describe, expect, it } from "vitest";
import { invoiceIdFor } from "./invoice-id";

const alice = "0xD72619Bf4808A9Ea6EBaD4B2635F2906F53FE63e";

describe("invoiceIdFor", () => {
  it("gives the same key whether the invoice named the payee by checksummed or lowercase address", () => {
    const a = invoiceIdFor({ source: "owner", paymentId: "row-1", payeeAddress: alice, invoiceRef: "INV-2290" });
    const b = invoiceIdFor({ source: "owner", paymentId: "row-2", payeeAddress: alice.toLowerCase(), invoiceRef: " inv-2290 " });
    expect(a).toBe(b);
  });

  it("separates different invoices to the same payee", () => {
    const a = invoiceIdFor({ source: "owner", paymentId: "row-1", payeeAddress: alice, invoiceRef: "INV-1" });
    const b = invoiceIdFor({ source: "owner", paymentId: "row-1", payeeAddress: alice, invoiceRef: "INV-2" });
    expect(a).not.toBe(b);
  });

  it("never lets a public try share an owner invoice's key", () => {
    const owner = invoiceIdFor({ source: "owner", paymentId: "row-1", payeeAddress: alice, invoiceRef: "INV-1" });
    const publicTry = invoiceIdFor({ source: "public", paymentId: "row-1", payeeAddress: alice, invoiceRef: "INV-1" });
    expect(publicTry).not.toBe(owner);
  });
});
