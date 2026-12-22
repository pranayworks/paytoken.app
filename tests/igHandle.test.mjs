import { test } from "node:test";
import assert from "node:assert/strict";
import { igHandle } from "../lib/site.js";

test("shop Instagram: handle, @handle or profile link become the handle; anything else is refused", () => {
  assert.equal(igHandle("@ravi.tea"), "ravi.tea");
  assert.equal(igHandle("ravi_tea_point"), "ravi_tea_point");
  assert.equal(igHandle("https://www.instagram.com/ravi.tea/?igsh=abc123"), "ravi.tea");
  assert.equal(igHandle("instagram.com/ravi.tea"), "ravi.tea");
  assert.equal(igHandle("ravi tea"), "");
  assert.equal(igHandle("<script>"), "");
  assert.equal(igHandle(""), "");
});
