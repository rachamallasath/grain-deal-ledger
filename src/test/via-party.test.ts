import { describe, expect, it } from "vitest";
import { viaPartyDirection } from "@/components/crm/payment-form";

describe("payment through another party", () => {
  it("paying Y through X: X is the payer, so X's receivable goes down", () => {
    expect(viaPartyDirection("supplier_payment", "Y", "X", "dealY", "dealX")).toEqual(
      { from_party_id: "X", to_party_id: "Y", from_deal_id: "dealX", to_deal_id: "dealY" });
  });
  it("receiving from X by having X pay Y: X is still the payer", () => {
    expect(viaPartyDirection("buyer_receipt", "X", "Y", "dealX", null)).toEqual(
      { from_party_id: "X", to_party_id: "Y", from_deal_id: "dealX", to_deal_id: null });
  });
});
