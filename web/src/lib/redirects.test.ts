import { test } from "node:test";
import assert from "node:assert/strict";
import { safeExternalUrl, safeInternalPath } from "./redirects.ts";

test("safeInternalPath keeps same-site paths", () => {
  assert.equal(safeInternalPath("/pay/KNK1ABC"), "/pay/KNK1ABC");
  assert.equal(safeInternalPath("/dashboard?x=1"), "/dashboard?x=1");
});

test("safeInternalPath rejects other origins and junk", () => {
  for (const bad of ["//evil.example", "/\\evil.example", "https://evil.example", "evil", "", null, undefined, 42, "/a\nb"]) {
    assert.equal(safeInternalPath(bad), null, String(bad));
  }
});

test("safeExternalUrl only allows http(s) URLs", () => {
  assert.equal(safeExternalUrl("https://shop.example/ok?payment_request=1"), "https://shop.example/ok?payment_request=1");
  assert.equal(safeExternalUrl("http://localhost:4000/ok"), "http://localhost:4000/ok");
  for (const bad of ["javascript:alert(1)", "data:text/html,hi", "/relative", "", null]) {
    assert.equal(safeExternalUrl(bad), null, String(bad));
  }
});
