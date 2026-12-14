import assert from "assert";
import { isValidCedula, isValidDocument, normalizePhone } from "./validate";

// Autoverificación: npx ts-node-dev --transpile-only src/utils/validate.check.ts
assert.equal(isValidCedula("0102030405"), false);
assert.equal(isValidCedula("1710034065"), true);
assert.equal(isValidCedula("0926687856"), true);
assert.equal(isValidCedula("1710034066"), false);
assert.equal(isValidDocument("1710034065001"), true);
assert.equal(isValidDocument("AB123456"), true);
assert.equal(isValidDocument("12345"), false);
assert.equal(normalizePhone("+593 98 780 4520"), "0987804520");
assert.equal(normalizePhone("0987804520"), "0987804520");
assert.equal(normalizePhone("123"), "");
console.log("validate: ok");
