import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// The decide guidance in skills/run-workflow-products/SKILL.md is what an agent follows when it
// approves or returns a person's approval request, and the other checks here read only its format
// and metadata. These pin the rules whose loss would make an agent decide without the person's
// consent, decide a request twice, or send the opposite decision while the first may still take
// effect (U-14, F-126). Each rule is checked both ways: the sentence that states it is there, and
// no sentence in the same paragraph says the opposite. The facts behind them are platform-core's:
// a request's version goes up only as it stops being pending (data-foundation
// approval-endings.ts endApprovalRequestInTx), and a conflict can come back for a request still
// pending at the listed version (approvals.ts: a WP-05 transaction already received, a WP-04
// proposal at another revision). mcp-server's decideApprovalRequest description says the same.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const skill = await readFile(path.join(root, "skills/run-workflow-products/SKILL.md"), "utf8");
const lines = skill.split("\n");

/** The one line that starts with `start` (a paragraph or list item is one line in this file). */
function lineStarting(start) {
  const found = lines.filter((l) => l.startsWith(start));
  assert.equal(found.length, 1, `exactly one line of SKILL.md starts with ${JSON.stringify(start)}`);
  return found[0];
}

const decide = lineStarting("4. **Decide.**");
const conflict = lineStarting("   - **`conflict`.**");
const reconnect = lineStarting("- On a retry after a start, cancel or decide that did not answer");

test("a pending request keeps the version the list answered", () => {
  assert.ok(
    decide.includes(
      "A request's `version` changes only when it stops being pending, so a pending request is still at the `version` the list answered.",
    ),
  );
  for (const text of [decide, conflict, reconnect]) {
    assert.doesNotMatch(text, /pending request (may|can|might) change (its )?`?version`?/i);
    assert.doesNotMatch(text, /`?pending`? at (an?other|a different|a new) `?version`?/i);
  }
});

test("a listing that still shows the request pending does not end an unknown outcome", () => {
  assert.ok(decide.includes("A listing that still shows it `pending` does not end it."));
  assert.ok(
    decide.includes(
      "Only these do: a listing that shows the request decided, or an answer to the same decision sent again with the same `commandId`.",
    ),
  );
  assert.doesNotMatch(decide, /`pending` (ends|resolves|confirms) (it|the unknown)/i);
});

test("a conflict on a request no longer pending is not decided again", () => {
  assert.ok(conflict.includes("If it no longer shows `pending`, do not decide it again."));
  assert.doesNotMatch(conflict, /no longer shows `pending`, (decide|send)/i);
});

test("a conflict on a request still pending is decided again only with the person's new yes", () => {
  assert.ok(
    conflict.includes(
      "If it still shows `pending`, tell the person it could not be decided as sent, and decide again only with their new yes, using the `version` the list answered and a new `commandId`.",
    ),
  );
  assert.doesNotMatch(conflict, /decide (it )?again (immediately|at once|right away|without)/i);
});

test("after reconnecting, a different decision or reason is not sent while the first may take effect", () => {
  assert.ok(
    reconnect.includes(
      "If they now want a different decision or reason, do not send it: tell them it cannot go while the first one may still take effect.",
    ),
  );
  assert.doesNotMatch(reconnect, /different decision or reason, send/i);
  assert.ok(reconnect.includes("never send the opposite decision while its outcome is unknown"));
});
