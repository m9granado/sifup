import { strict as assert } from "node:assert";
import { test } from "node:test";
import { waitlistCapacityLabel } from "./match-detail-ux";
import { squadTargetFor } from "./sifup-constants";

test("espera insuficiente, suficiente y plantel completo", () => {
  assert.equal(waitlistCapacityLabel(4, 3, 14), "si se incluyen los 3 en espera, aún faltan 7 para el objetivo de 14");
  assert.match(waitlistCapacityLabel(4, 10, 14), /suficientes.*si se incluyen/);
  assert.match(waitlistCapacityLabel(4, 12, 14), /suficientes/);
  assert.match(waitlistCapacityLabel(14, 3, 14), /plantel completo/);
  assert.match(waitlistCapacityLabel(15, 3, 14), /plantel completo/);
  assert.match(waitlistCapacityLabel(4, 0, 14), /faltan 10/);
});

test("el objetivo clásico y 7x7 puede diferir del formato", () => {
  assert.equal(squadTargetFor({ matchFormat: "clasico", squadTarget: 14 }), 14);
  assert.equal(squadTargetFor({ matchFormat: "7x7", squadTarget: 12 }), 12);
  assert.equal(squadTargetFor({ matchFormat: "rey_de_la_cancha", squadTarget: 14 }), 18);
});
