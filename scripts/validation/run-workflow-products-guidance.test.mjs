import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// The decide guidance in skills/run-workflow-products/SKILL.md is what an agent follows when it
// approves or returns a person's approval request, and the other checks here read only its format
// and metadata. These pin the rules whose loss would make an agent decide without the person's
// consent, decide a request twice, or send the opposite decision while the first may still take
// effect (U-14, F-126). Each rule is pinned by the exact sentences quoted below, taken from steps
// 2, 4 and 5 of "Approve or return WP-04 bills", its examples, the reconnect bullet and the WP-05
// bullets, so deleting or rewriting one of them fails here. Not every sentence of SKILL.md that
// restates a rule is quoted: a restatement left out can change without failing these tests.
// The checks against the opposite are narrower: they fail only on a few known wordings of it
// (Codex's PR #12 mutants among them), anywhere in SKILL.md. A contradiction added in other words
// passes them; they do not prove that no sentence says the opposite. A correct new sentence that
// matches one of those patterns fails too: reword it or narrow the pattern. Rewording a pinned
// sentence is fine: update the pin and keep the rule.
// The facts behind the rules are platform-core's: a request's version goes up only as it stops
// being pending (data-foundation approval-endings.ts endApprovalRequestInTx), and a conflict can
// come back for a request still pending at the listed version (approvals.ts: a WP-05 transaction
// already received, a WP-04 proposal at another revision). mcp-server's decideApprovalRequest
// description says the same.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const skill = await readFile(path.join(root, "skills/run-workflow-products/SKILL.md"), "utf8");
const lines = skill.split("\n");

/**
 * The one line that starts with `start` (each paragraph and list item is one line in this file).
 * It throws when the item's opening words changed, or the item was deleted or duplicated: fix the
 * anchor, or restore the rule if the item was removed. If SKILL.md is ever hard-wrapped, this
 * returns only the item's first line and the pinned sentences below stop matching: unwrap the
 * file, do not shorten the pins.
 */
function lineStarting(start) {
  const found = lines.filter((l) => l.startsWith(start));
  assert.equal(found.length, 1, `exactly one line of SKILL.md starts with ${JSON.stringify(start)}`);
  return found[0];
}

const decide = lineStarting("4. **Decide.**");
const tell = lineStarting("5. **Tell the person what happened**");
const conflict = lineStarting("   - **`conflict`.**");
const reconnect = lineStarting("- On a retry after a start, cancel or decide that did not answer");
const conflictExample = lineStarting("- The call answers `conflict`.");
const timeoutExample = lineStarting("- The first call times out.");
const wp04Yes = lineStarting("2. **Get a yes for each one.**");
const wp05Yes = lineStarting("   - **Get a yes for each one.**");
const wp05Return = lineStarting("   - **Return and decide.**");

test("a pending request keeps the version the list answered", () => {
  assert.ok(
    decide.includes(
      "A request's `version` changes only when it stops being pending, so a pending request is still at the `version` the list answered.",
    ),
  );
  assert.doesNotMatch(skill, /pending request (may|can|might) change (its )?`?version`?/i);
  assert.doesNotMatch(skill, /`?pending`? at (an?other|a different|a new) `?version`?/i);
});

test("while a decision's outcome is unknown, nothing but the same decision is sent", () => {
  assert.ok(
    decide.includes(
      "While the outcome is unknown, never send the opposite decision (returning a bill you may have approved, or the reverse), a different reason or a new `commandId`:",
    ),
  );
  assert.ok(
    decide.includes(
      "if they now want something else, tell them it cannot go until one of those shows what the first send did.",
    ),
  );
  assert.ok(
    timeoutExample.includes(
      "you do not send the opposite decision, a different reason or a new `commandId` meanwhile, even when the list still shows it `pending`.",
    ),
  );
  assert.ok(
    decide.includes(
      "Any change to the decision, the reason or the `expectedVersion` takes a new `commandId`, and only once the first one's outcome is known.",
    ),
  );
  assert.ok(
    wp05Return.includes(
      "while an earlier decision's outcome is unknown, only that same decision may go again, unchanged, as step 4 says.",
    ),
  );
  assert.ok(
    wp04Yes.includes(
      "Leave out of \"all\", or of a group they name, any request whose earlier decision's outcome is still unknown (step 4), and say which one and why.",
    ),
  );
  assert.ok(
    wp05Yes.includes(
      "Leave out of \"all\" any difference whose earlier decision's outcome is still unknown",
    ),
  );
});

test("a listing that still shows the request pending does not end an unknown outcome", () => {
  assert.ok(decide.includes("A listing that still shows it `pending` does not end it."));
  assert.ok(
    decide.includes(
      "Only these do: a listing that shows the request decided, or an answer to the same decision sent again with the same `commandId`.",
    ),
  );
  assert.doesNotMatch(skill, /`pending` (ends|resolves|confirms) (it|the unknown)/i);
});

test("a refusal on a resend is an unknown outcome, not a first send's refusal", () => {
  assert.ok(
    decide.includes(
      "On a resend, a refusal (such as `conflict`) does not prove the decision was not made: your first send may already have decided it, so treat it like no answer.",
    ),
  );
  assert.ok(
    tell.includes(
      "a refusal on a resend is step 4's case, since your first send may have decided it.",
    ),
  );
  assert.ok(
    conflict.includes("(A `conflict` on a resend is step 4's case: your first send may have decided it.)"),
  );
});

test("a conflict on a request no longer pending is not decided again", () => {
  assert.ok(conflict.includes("If it no longer shows `pending`, do not decide it again."));
  assert.ok(
    conflictExample.includes(
      "so you tell them someone else already decided it and do not decide it again.",
    ),
  );
  assert.doesNotMatch(skill, /no longer shows `pending`, (decide|send)/i);
});

test("a conflict on a request still pending is decided again only with the person's new yes", () => {
  assert.ok(
    conflict.includes(
      "If it still shows `pending`, tell the person it could not be decided as sent, and decide again only with their new yes, using the `version` the list answered and a new `commandId`.",
    ),
  );
  assert.doesNotMatch(skill, /decide (it )?again (immediately|at once|right away|without)/i);
});

test("after reconnecting, a different decision or reason is not sent while the first may take effect", () => {
  assert.ok(
    reconnect.includes(
      "If they now want a different decision or reason, do not send it: tell them it cannot go while the first one may still take effect.",
    ),
  );
  assert.ok(reconnect.includes("never send the opposite decision while its outcome is unknown"));
  assert.ok(
    reconnect.includes("if it no longer shows `pending`, tell them what it shows and send nothing;"),
  );
  assert.ok(
    reconnect.includes(
      "if you do not find it or a page fails, say its state is unknown and send nothing.",
    ),
  );
  assert.doesNotMatch(skill, /different decision or reason, send/i);
});
