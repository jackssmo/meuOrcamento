import { expect, it, vi } from "vitest";
import { bankRows } from "./BankFeed";
it("fetches posted BRL entries for preview across pages without sending secrets in query strings", async () => {
  const t = {
    id: "a",
    amount: 12.34,
    status: "POSTED",
    date: "2026-01-11T12:00:00Z",
    description: "Pix",
    currencyCode: "BRL",
    type: "DEBIT",
  };
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ apiKey: "demo" }))
    .mockResolvedValueOnce(Response.json({ results: [t, { ...t, status: "PENDING" }], totalPages: 2 }))
    .mockResolvedValueOnce(Response.json({ results: [{ ...t, id: "b", type: "CREDIT" }], totalPages: 2 }));
  const rows = await bankRows(
    { clientId: "user", clientSecret: "private", accountId: "bank", local: 1 },
    request,
  );
  expect(rows).toMatchObject([
    { type: "expense", reference: "pluggy:a", account_id: 1 },
    { type: "income", reference: "pluggy:b" },
  ]);
  expect(request.mock.calls[2]?.[0]).not.toContain("private");
});
