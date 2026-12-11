import { test } from "node:test";
import assert from "node:assert/strict";
import { seedData } from "./mock-data";
import { projectSifupData } from "./sifup-projection";

test("public serialization excludes private fields and does not invent zero payments", () => {
  const data = structuredClone(seedData);
  data.players[0].phone = "SECRET_PHONE";
  data.matchPlayers[0].phone = "SECRET_MATCH_PHONE";
  data.matchPlayers[0].note = "SECRET_NOTE";
  data.matchPlayers[0].amountPaid = 987654321;
  data.clubFinance.account = "SECRET_ACCOUNT";
  const result = projectSifupData(data, { contacts: false, finances: false, notes: false });
  const json = JSON.stringify(result);
  for (const value of ["SECRET_PHONE", "SECRET_MATCH_PHONE", "SECRET_NOTE", "SECRET_ACCOUNT", "987654321", '"amountPaid"', '"paymentStatus"', '"totalCost"']) assert.equal(json.includes(value), false, value);
  assert.equal(result.matchPlayers[0].amountPaid, undefined);
  assert.deepEqual(result.monthlyPayments, []);
  assert.equal(result.players[0].name, data.players[0].name);
});

test("permissions independently expose only their own fields", () => {
  const data = structuredClone(seedData);
  const finance = projectSifupData(data, { contacts: false, finances: true, notes: false });
  assert.equal(finance.matchPlayers[0].amountPaid, data.matchPlayers[0].amountPaid);
  assert.equal(finance.players[0].phone, "");
  assert.equal(finance.matchPlayers[0].note, "");
  const contacts = projectSifupData(data, { contacts: true, finances: false, notes: false });
  assert.equal(contacts.players[0].phone, data.players[0].phone);
  assert.equal(contacts.matchPlayers[0].amountPaid, undefined);
});
