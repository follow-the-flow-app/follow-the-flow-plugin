import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// The decide guidance in skills/run-workflow-products/ (SKILL.md and its references/wp04.md and
// references/wp05.md) is what an agent follows when it
// approves or returns a person's approval request, and the other checks here read only its format
// and metadata. These pin the rules whose loss would make an agent decide without the person's
// consent, decide a request twice, or send the opposite decision while the first may still take
// effect (U-14, F-126), or tell the person a wrong next step after a refusal, page bank statements
// wrongly, or mispredict which WP-05 lines a run takes (U-37, F-182), or take an answer of
// `unavailable` for a refusal or leave a run stuck after one (U-45, F-199). Each rule is pinned by
// the exact sentences quoted below, taken from steps 2, 4 and 5 of "Approve or return WP-04 bills",
// its examples, "Follow it", the reconnect bullet, "When start does not answer", "Cancel a run", and
// WP-05 steps 1, 3 (closing paragraph), 4 (opening paragraph and bullets) and 5 and its examples, so
// deleting or rewriting one of them fails here. Not every sentence of these files that restates a rule is quoted: a restatement
// left out can change without failing these tests.
// The checks against the opposite are narrower: they fail only on a few known wordings of it
// (Codex's PR #12 mutants among them), anywhere in SKILL.md or its references (U-37's `fix ... with` check only in
// the `rule_violation` bullet). A contradiction added in other words
// passes them; they do not prove that no sentence says the opposite. A correct new sentence that
// matches one of those patterns fails too: reword it or narrow the pattern. Rewording a pinned
// sentence is fine: update the pin and keep the rule.
// The facts behind the rules are platform-core's: a request's version goes up only as it stops
// being pending (data-foundation approval-endings.ts endApprovalRequestInTx), and a conflict can
// come back for a request still pending at the listed version (approvals.ts: a WP-05 transaction
// already received, until platform-core !103 answers rule_violation for it; a WP-04 proposal at
// another revision). mcp-server's decideApprovalRequest
// description says the same.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const skillDir = path.join(root, "skills/run-workflow-products");
const skill = await readFile(path.join(skillDir, "SKILL.md"), "utf8");
/**
 * Every entry of references/, whatever its kind, except dot files such as a Finder .DS_Store; only
 * the .md files are read below.
 */
const referenceEntries = (await readdir(path.join(skillDir, "references"))).filter((n) => !n.startsWith(".")).sort();
/** [path relative to the skill, text]: SKILL.md, then each .md file in references/ by name. */
const sources = [
  ["SKILL.md", skill],
  ...(await Promise.all(
    referenceEntries
      .filter((n) => n.endsWith(".md"))
      .map(async (n) => [`references/${n}`, await readFile(path.join(skillDir, "references", n), "utf8")]),
  )),
];
/** SKILL.md and its references as one text: the checks that a wording is absent (`doesNotMatch`) read all of it. */
const guidance = sources.map(([, text]) => text).join("\n");
const guidanceLines = guidance.split("\n");

/**
 * The one line of SKILL.md or its references that starts with `start` (each paragraph and list
 * item is one line in these files), which must be in `file`: a rule moved into another guide is
 * one an agent reading the right guide no longer sees.
 * It throws when the item's opening words changed, or the item was deleted, duplicated or moved to
 * another file: fix the anchor, or restore the rule if the item was removed. If one of them is ever
 * hard-wrapped, this returns only the item's first line and the pinned sentences below stop
 * matching: unwrap the file, do not shorten the pins.
 */
function lineStarting(start, file) {
  const found = sources.flatMap(([name, text]) =>
    text
      .split("\n")
      .filter((l) => l.startsWith(start))
      .map((l) => [name, l]),
  );
  assert.equal(found.length, 1, `exactly one line of SKILL.md or its references starts with ${JSON.stringify(start)}`);
  assert.equal(found[0][0], file, `the line starting with ${JSON.stringify(start)} is in ${file}`);
  return found[0][1];
}

const decide = lineStarting("4. **Decide.**", "references/wp04.md");
const tell = lineStarting("5. **Tell the person what happened**", "references/wp04.md");
const conflict = lineStarting("   - **`conflict`.**", "references/wp04.md");
const reconnect = lineStarting("- On a retry after a start, cancel or decide that did not answer", "SKILL.md");
const conflictExample = lineStarting("- The call answers `conflict`.", "references/wp04.md");
const timeoutExample = lineStarting("- The first call times out.", "references/wp04.md");
const wp04Yes = lineStarting("2. **Get a yes for each one.**", "references/wp04.md");
const wp05Yes = lineStarting("   - **Get a yes for each one.**", "references/wp05.md");
const wp05Return = lineStarting("   - **Return and decide.**", "references/wp05.md");

test("a pending request keeps the version the list answered", () => {
  assert.ok(
    decide.includes(
      "A request's `version` changes only when it stops being pending, so a pending request is still at the `version` the list answered.",
    ),
  );
  assert.doesNotMatch(guidance, /pending request (may|can|might) change (its )?`?version`?/i);
  assert.doesNotMatch(guidance, /`?pending`? at (an?other|a different|a new) `?version`?/i);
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
  assert.doesNotMatch(guidance, /`pending` (ends|resolves|confirms) (it|the unknown)/i);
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
  assert.doesNotMatch(guidance, /no longer shows `pending`, (decide|send)/i);
});

test("a conflict on a request still pending is decided again only with the person's new yes", () => {
  assert.ok(
    conflict.includes(
      "If it still shows `pending`, tell the person it could not be decided as sent, and decide again only with their new yes, using the `version` the list answered and a new `commandId`.",
    ),
  );
  assert.doesNotMatch(guidance, /decide (it )?again (immediately|at once|right away|without)/i);
});

test("after reconnecting, a different decision or reason is not sent while the first may take effect", () => {
  assert.ok(
    reconnect.includes(
      "If they now want a different decision or reason, do not send it: tell them it cannot go while the first one may still take effect.",
    ),
  );
  assert.ok(reconnect.includes("never send the opposite decision while its outcome is unknown"));
  assert.ok(
    reconnect.includes(
      "if you do not find it or a page fails, say its state is unknown and send nothing.",
    ),
  );
  assert.doesNotMatch(guidance, /different decision or reason, send/i);
});

// U-37 (plugin PR #13 Codex #1, #3; F-182). The facts are platform-core's at 161d7fd4 and
// mcp-server's at 21007795. A decide answers `rule_violation` with no details: refusals.ts maps C's
// RuleViolationError without them, and data-foundation approvals.ts throws it only on an approval,
// by the person who sent the request (excludedDeciders: requesterOf) or for a Run that has ended
// (assertRunNotEnded); with no details, mcp-server tools.ts passes only the code. platform-core !103 adds a third, for
// a WP-05 request only (wp/wp05/approval-subject.ts decideInTx): its bank transaction was already received, which
// answered `conflict` before it. A listed request names who sent it (`requestedByActor`, `user:<userId>` for a person)
// but not whether its transaction was received. One WP-05 run takes the handled
// lines `auto`, then `approval`, then `work_item` (step-operations.ts plan, step-list.ts), up to
// 200. A statement cursor opens only under the filters it was issued with (domain-query.ts
// CursorScope), else invalid_input; mcp-server's listBankStatements description says the same.
const ruleViolation = lineStarting("   - **`rule_violation`.**", "references/wp04.md");
const invalidInput = lineStarting("   - **`invalid_input`** (or another refusal with `details`).", "references/wp04.md");
const wp05Answered = lineStarting("   - **What the call answered.**", "references/wp05.md");
const wp05Start = lineStarting("   In everything WP-05 shows,", "references/wp05.md");
const findStatement = lineStarting("1. **Find the statement.**", "references/wp05.md");
const wp05Report = lineStarting("5. **Report the result.**", "references/wp05.md");

test("a rule_violation has no field to fix, and its next step comes only from a confirmed state", () => {
  assert.ok(
    ruleViolation.includes(
      "It has no `details`: a rule refused the decision and there is no field to fix, so do not ask the person to change one, and do not send the same decision again.",
    ),
  );
  assert.ok(ruleViolation.includes("Name a next step only from what you can confirm:"));
  assert.ok(ruleViolation.includes("None of them stops a return."));
  assert.ok(
    ruleViolation.includes(
      "say the run has ended, so the request can now only be returned, and return it only with their yes and a reason.",
    ),
  );
  assert.ok(
    ruleViolation.includes(
      "If it still shows `pending` and its run has not ended, a WP-04 bill was refused by the first rule: say they started the run that sent it, so another owner or an admin has to approve it, or they can return it.",
    ),
  );
  assert.ok(
    ruleViolation.includes(
      "If you do not find it, or a page or the run check fails, say you cannot tell why it was refused, and do not decide it again.",
    ),
  );
  assert.ok(invalidInput.includes("Say which field and why, as the `details` give them"));
  assert.doesNotMatch(guidance, /`invalid_input`, `rule_violation`/);
  assert.doesNotMatch(ruleViolation, /fix (it|the field) with/i);
});

test("a refused WP-05 approval may be for a transaction already received, which another approver cannot get past", () => {
  // The third rule is a difference's only, and an older server answers `conflict` for it: both bullets stand.
  assert.ok(
    ruleViolation.includes(
      "and, only for a WP-05 difference (`bank_transaction`), one whose bank transaction was already received can no longer be approved by anyone (the server may answer `conflict` for this one instead: then go by that bullet).",
    ),
  );
  assert.ok(
    conflict.includes("(for a WP-05 difference, its bank transaction was already received, so it can only be returned)"),
  );
  // What the agent can confirm is who sent it; the rest is said as likely, never as the reason. Once the
  // run has ended, that is the reason (decide checks it before who sent it), so who sent it is compared only
  // while the run has not ended.
  assert.ok(
    ruleViolation.includes(
      "If it still shows `pending` and its run has not ended, a WP-05 difference was refused by either the first rule or the third: only then call `getUserInfo` and compare the request's `requestedByActor` with `user:` followed by the `userId` it answers.",
    ),
  );
  assert.equal(ruleViolation.split("call `getUserInfo`").length, 2);
  assert.ok(
    ruleViolation.includes(
      "If they are the same, say the person started the run that sent it, so they may not approve it, and that another owner or an admin can approve it only if its bank transaction was not already received, which you cannot tell; they can also return it.",
    ),
  );
  assert.ok(
    ruleViolation.includes(
      "If they differ, say its bank transaction was most likely already received, that you cannot confirm it, and that it can then only be returned; do not suggest that another owner or an admin approve it.",
    ),
  );
  assert.ok(
    ruleViolation.includes(
      "If `getUserInfo` fails, or the request has no `requestedByActor`, name both as possible, say you cannot tell which, and do not suggest that another owner or an admin approve it.",
    ),
  );
  assert.ok(ruleViolation.includes("Whichever it was, return it only with their yes and a reason (step 3)."));
  assert.ok(
    wp05Answered.includes(
      "A `rule_violation` to a first decide can have a reason only a difference has: its bank transaction was already received, so nobody can approve it and it can only be returned. The answer does not say which reason it was: before you name one, or send the person to another owner or an admin, check as the `rule_violation` bullet in step 5 of \"Approve or return WP-04 bills\" says.",
    ),
  );
  assert.equal(
    lineStarting("- The approval of a difference answers `rule_violation`.", "references/wp05.md"),
    "- The approval of a difference answers `rule_violation`. You list again without a `status`: it still shows `pending`, `getWorkflowRun` shows its run `waiting`, and its `requestedByActor` is not `user:` followed by the `userId` that `getUserInfo` answers. You say: \"The approval was refused, and the answer doesn't say why. Most likely this payment was already received, but I can't confirm that. If so, nobody can approve it any more, and it can only be returned. Do you want to return it, and for what reason?\" You do not suggest another owner or an admin, and you return it only after their yes and with their reason.",
  );
  // The wording before !103: a pending request of a run still going on was always the sender's own.
  assert.doesNotMatch(guidance, /its run has not ended, the rule was the first one/);
  assert.doesNotMatch(guidance, /Two rules refuse an approval this way/);
});

test("one WP-05 run takes the auto, then approval, then work_item lines, not the earliest by booking date", () => {
  assert.ok(
    wp05Start.includes(
      "One run handles at most 200 of these lines, the `auto` lines first, then the `approval` lines, then the `work_item` lines, which is not the order the preview lists them in:",
    ),
  );
  assert.ok(
    wp05Report.includes(
      "running WP-05 again on the same statement takes its lines again in the order step 3 says (`auto`, then `approval`, then `work_item`), counting from the start, not from where this run stopped:",
    ),
  );
  assert.doesNotMatch(guidance, /200[^.]*booking date/);
  assert.doesNotMatch(guidance, /starts again from the earliest lines/);
});

test("a statement cursor goes only with the filters of its first page", () => {
  assert.ok(
    findStatement.includes(
      "the cursor holds the filters it was issued with: a cursor sent with other filters, or without them, is refused as `invalid_input`; then list again from the first page, with the filters you mean)",
    ),
  );
  assert.doesNotMatch(guidance, /cursor alone lists/);
});

// U-45 (F-199). Since mcp-server 1ea2d17e (!40) a tool may answer `unavailable`: Follow The Flow could
// not answer just now, which is not a refusal. The descriptions of startWorkflowRun,
// cancelWorkflowRun and decideApprovalRequest there say to send the same call again, and these pin
// the same rule here. The one more send after the run or the request shows the result is
// platform-core's, at 32b4a730: a decide can be recorded and its run not told (operations/approvals.ts
// decide, signalRun), and a run can be cancelled and not closed out (run-operations.ts
// closeOutCancelled). Only the same cancel sent again closes that run out. The same decision sent
// again tells the run now; without it the run goes on only at its next decision or the deadline.
// Neither changes anything twice.
const startNoAnswer = lineStarting("The run may already have started even when start did not answer with it:", "SKILL.md");
const cancelNoAnswer = lineStarting("- **No answer** (", "SKILL.md");
const cancelFindOut = lineStarting("**Find out what happened.**", "SKILL.md");

test("unavailable is no answer to a start, a cancel or a decide, never a refusal", () => {
  assert.ok(
    startNoAnswer.includes(
      "it answers `unavailable` (Follow The Flow could not answer just now; it is not a refusal), or it answers 401 and you have signed in again — call `startWorkflowRun` again with **the same** `prepareId`.",
    ),
  );
  assert.ok(
    cancelNoAnswer.startsWith(
      "- **No answer** (a timeout, a dropped connection, a server error, an answer of `unavailable`, or 401 and you have signed in again).",
    ),
  );
  assert.ok(
    cancelNoAnswer.includes(
      "`unavailable` means Follow The Flow could not answer just now: it is not a refusal, and the cancel may still have gone through.",
    ),
  );
  assert.ok(
    cancelNoAnswer.includes(
      "Wait a moment and call `cancelWorkflowRun` again with the same `workflowProduct` and `runId`, up to three times:",
    ),
  );
  assert.ok(
    decide.includes(
      "When the call does not answer (a timeout, a dropped connection, a server error, an answer of `unavailable`, or 401 and you have signed in again), send the same decision again with the same `commandId`:",
    ),
  );
  assert.ok(
    decide.includes(
      "`unavailable` means Follow The Flow could not answer just now: it is not a refusal, even to a first send.",
    ),
  );
  assert.ok(
    wp05Return.includes(
      "resent unchanged when a call does not answer, exactly as steps 3 and 4 of \"Approve or return WP-04 bills\" say:",
    ),
  );
});

test("resending a start, a cancel or a decide stops after three tries", () => {
  assert.ok(startNoAnswer.includes("Retry up to three times."));
  assert.ok(cancelNoAnswer.includes("If it still does not answer, find out what happened (below)."));
  assert.ok(decide.includes("Resend up to three times."));
});

test("a run shown cancelled after a cancel that did not answer gets the same cancel once more", () => {
  assert.ok(
    cancelFindOut.includes(
      "If it shows the run `cancelled`, tell the person it is cancelled. Only in that case, and only if at least one of your cancels did not answer and none has answered `cancelled`, its approval requests and follow-up work may still not be closed out: wait a moment and send the same cancel once more, before you end your reply. If it answers `cancelled`, the cancel is complete: do not say they may still be open. It is one send, not another round of resends: if it fails too, do not send it again now; tell the person the run is cancelled but those may still be open, and that you can send the cancel again when they ask.",
    ),
  );
  assert.ok(
    cancelFindOut.includes(
      "If it shows the run still running or waiting, tell them that state and that the cancel is not confirmed;",
    ),
  );
  assert.ok(
    cancelFindOut.includes(
      "If `getWorkflowRun` fails or is refused, say the cancel is not confirmed and the state is unknown, and give the `runId`.",
    ),
  );
  assert.ok(
    cancelFindOut.includes(
      "Say a run is cancelled only when `cancelWorkflowRun` or `getWorkflowRun` shows it `cancelled`.",
    ),
  );
  assert.ok(
    reconnect.includes(
      "If it shows `cancelled`, the one more cancel that paragraph asks for can go only once they have reconnected: tell them so, and send it then without asking again, since the run is already cancelled. If it then answers `cancelled`, the cancel is complete: tell them so, and do not say anything may still be open.",
    ),
  );
  // "Without asking again" is for a run already cancelled: while it still goes on, the cancel needs a new yes.
  assert.ok(
    reconnect.includes(
      "If it is still running or waiting, the yes they gave before does not carry over: once they have reconnected, ask whether they still want it cancelled, and only on their yes go on as \"Cancel a run\" says, with the same `workflowProduct` and `runId`.",
    ),
  );
});

test("a cancel answered `cancelled` is complete, also when it was sent again", () => {
  // Agents whose resend had answered `cancelled` checked the run and sent it once more (U-45 test A).
  assert.equal(
    lineStarting("- **The run, with status `cancelled`.**", "SKILL.md"),
    "- **The run, with status `cancelled`.** Tell the person the run is cancelled. Cancelling a run that is already cancelled answers the same result again. The cancel is complete, also when an earlier one did not answer and this is a resend: do not send it again, and do not say anything may still be open.",
  );
});

test("a request shown decided as sent after an unavailable gets the same decision once more", () => {
  // The rule has an item of its own, right after step 4's paragraph: inside that paragraph an agent
  // read it and still left the send out (U-45 test A).
  const oneMore = lineStarting(
    "   - **The list shows it decided as you sent it, after a send answered `unavailable`: you are not done.**",
    "references/wp04.md",
  );
  assert.equal(guidanceLines[guidanceLines.indexOf(decide) + 1], oneMore);
  // Both moved together would still be neighbors, so step 5, which reports and follows the run, must come after.
  assert.ok(guidanceLines.indexOf(oneMore) < guidanceLines.indexOf(tell), "the one more send comes before step 5");
  assert.ok(
    decide.includes(
      "If a send answered `unavailable` and it shows the request decided as you sent it, you still have to send that same decision once more, as the bullet below says.",
    ),
  );
  assert.ok(
    oneMore.includes(
      "The decision stands but its run may not have gone on: wait a moment and send that same decision once more, before you end your reply, exactly as first sent and with the same `commandId`, and it tells the run again.",
    ),
  );
  assert.ok(oneMore.includes("Until that send answers with the request, do not say the run goes on, or will go on, by itself."));
  assert.ok(
    oneMore.includes(
      "After a 403 `insufficient_scope` it can go only once they have reconnected: tell them you still have to send it then.",
    ),
  );
  assert.ok(
    oneMore.includes(
      "It is one send, not another round of resends: if it fails too, do not send it again now; tell the person the decision stands but its run may not have gone on yet, and that you can send the decision again when they ask. `getWorkflowRun` showing the run `running` does not prove it was told: leave this warning out only when it shows the run has ended (`completed`, `failed`, `denied` or `cancelled`).",
    ),
  );
  assert.ok(
    reconnect.includes(
      "If it shows decided as you sent it after a send answered `unavailable`, the one more send that step 4 asks for can go only once they have reconnected: tell them so.",
    ),
  );
  assert.ok(
    reconnect.includes(
      "if it no longer shows `pending`, tell them what it shows and send nothing, except the one more send that step 4 asks for when a send answered `unavailable` and the request shows decided as you sent it;",
    ),
  );
});

test("a WP-05 difference shown decided as sent after an unavailable gets the one more send too", () => {
  // WP-05's guide says it itself: with only a pointer to step 4, an agent left the send out (U-45 test A).
  const oneMore = lineStarting(
    "   - **A difference shown decided as you sent it, after a send answered `unavailable`: you are not done.**",
    "references/wp05.md",
  );
  const before = lineStarting("   - **Return and decide.**", "references/wp05.md");
  assert.equal(guidanceLines[guidanceLines.indexOf(before) + 1], oneMore);
  // Both moved together would still be neighbors, so the item that follows the run must come after (Codex, PR #18).
  const answered = lineStarting("   - **What the call answered.**", "references/wp05.md");
  assert.ok(
    guidanceLines.indexOf(oneMore) < guidanceLines.indexOf(answered),
    "the one more send comes before the run is followed",
  );
  assert.ok(
    oneMore.includes(
      "Its run may not have gone on: before you check the run or end your reply, send that same decision once more, with the same `commandId`, as the bullet under step 4 of \"Approve or return WP-04 bills\" says (after a 403 `insufficient_scope`, only once they have reconnected). Until that send answers with the request, do not say the run goes on, or will go on, by itself. If it fails too, do not send it again now: tell the person the decision stands but the run may not have gone on yet, and that you can send it again when they ask. `getWorkflowRun` showing the run `running` does not prove it was told: leave this warning out only when it shows the run has ended.",
    ),
  );
});

test("an example shows the one more send after an unavailable, answered and not", () => {
  assert.equal(
    lineStarting("- The first call and three resends all answer", "references/wp04.md"),
    "- The first call and three resends all answer `unavailable`. You list without a `status`, and it shows `approved`, as you sent it. You are not done: you send the same decision once more, exactly as before and with the same `commandId`. If that answers with the request, you say the bill is approved and go on as step 5 says. If it answers `unavailable` too, you do not send it again now: you say the bill is approved but its run may not have gone on yet, and that you can send the approval again when they ask.",
  );
});

test("WP-05 has an example of its own for the one more send, before the run is checked", () => {
  // Agents that listed the difference as approved and then saw the run `running` left the send out (U-45 test A).
  assert.equal(
    lineStarting("- The first approval of a difference and three resends", "references/wp05.md"),
    "- The first approval of a difference and three resends all answer `unavailable`. You list without a `status`, and it shows `approved`, as you sent it. You are not done: before you check the run, you send the same decision once more, exactly as before and with the same `commandId`. If that answers with the request, you say the difference is approved, not written off, and follow the run. If it answers `unavailable` too, you do not send it again now: you say the difference is approved but its run may not have gone on yet, and that you can send the approval again when they ask.",
  );
});

test("a run is not said to go on by itself until the one more send is answered", () => {
  assert.ok(
    lineStarting("6. **Follow it.**", "SKILL.md").includes(
      "and its `runId`, and that it goes on by itself, unless the one more send that step 4 of \"Approve or return WP-04 bills\" asks for has not been answered yet.",
    ),
  );
  const approved = lineStarting("   - **The request, approved or returned.**", "references/wp04.md");
  for (const line of [approved, wp05Answered]) {
    assert.ok(line.includes("goes on by itself (if step 4 "));
    assert.ok(line.includes("asks for one more send, the run may not have gone on until that decision, sent again then or later, answers with the request):"));
  }
  assert.ok(
    lineStarting("4. **Approve each difference.**", "references/wp05.md").includes(
      "say it goes on by itself only once it has shown `waiting` and none of its requests is pending any more, every page having answered, and, if step 4 of \"Approve or return WP-04 bills\" asks for one more send, that decision, sent again then or later, having answered with the request (\"What the call answered\").",
    ),
  );
});

// U-17 (W-18): a WP that has its own guide keeps it in one file in references/, read on demand, and
// SKILL.md keeps the shared flow and links each guide. The sections keep their headings, so a
// section quoted by name ("Approve or return WP-04 bills" step 1) still names one heading, now in a
// reference file. These tests also pin the two sentences of SKILL.md's guide list that send WP-05's
// approvals to wp04.md's steps.
const REFERENCES = {
  "references/wp04.md": "## Approve or return WP-04 bills",
  "references/wp05.md": "## Write off receivables with WP-05",
};

test("each WP section lives in its own reference file, listed in REFERENCES", () => {
  for (const [file, heading] of Object.entries(REFERENCES)) {
    const text = sources.find(([name]) => name === file)?.[1];
    assert.ok(text !== undefined, `${file} exists`);
    assert.equal(text.split("\n")[0], heading, `${file} starts with ${heading}`);
    assert.deepEqual(
      text.split("\n").filter((l) => l.startsWith("## ")),
      [heading],
      `${file} holds one section, its own`,
    );
    assert.ok(!skill.split("\n").includes(heading), `SKILL.md no longer holds ${heading}`);
  }
  assert.deepEqual(
    referenceEntries,
    Object.keys(REFERENCES)
      .map((f) => path.basename(f))
      .sort(),
    "every entry in references/ is a guide listed in REFERENCES",
  );
});

test("each SKILL.md link to a guide opens the file whose heading it names", () => {
  const links = [...skill.matchAll(/\]\((references\/[^)]*)\)/g)].map((m) => m[1]).sort();
  assert.deepEqual(links, Object.keys(REFERENCES).sort(), "SKILL.md links each guide once, and nothing else in references/");
  for (const [file, heading] of Object.entries(REFERENCES)) {
    const item = lineStarting(`- [${file}](${file}), `, "SKILL.md");
    assert.ok(item.includes(`"${heading.replace(/^## /, "")}"`), `the ${file} item names ${heading}`);
  }
});

test("SKILL.md sends WP-05's approvals to wp04.md's steps", () => {
  assert.ok(
    lineStarting("- [references/wp04.md](references/wp04.md), ", "SKILL.md").includes(
      "Its steps 1 to 5 are also how you list and decide WP-05's requests.",
    ),
  );
  assert.ok(
    lineStarting("- [references/wp05.md](references/wp05.md), ", "SKILL.md").includes(
      "Read wp04.md with it: its step 4 follows wp04.md's steps.",
    ),
  );
});

/**
 * Quoted names that name no heading or bold item, each with where it is. Each was moved byte for
 * byte from SKILL.md (U-17 moves the guides without rewording them, Q-21), so it is listed here
 * rather than fixed; rewording it belongs to the guidance's owner. Remove a line once it is fixed.
 * A quote that is speech, not a section name, can match the pattern too: reword the words after it,
 * or list it here with the reason.
 */
const KNOWN_DANGLING = {
  // references/wp05.md:5 (8dfd35b SKILL.md:126): step 4 has no item by that name.
  "When the person wants to decide them": "references/wp05.md",
};

test("every name quoted with what follows it is exactly one heading, or one bold item", () => {
  const quoted = new Set(
    [...guidance.matchAll(/"([A-Z][^"]+)"(?= step| says| say\b|\)|,| and|:| \(|'s| as | for )/g)].map((m) => m[1]),
  );
  assert.ok(quoted.size > 0, "the quoted-name pattern still finds names");
  for (const [name, file] of Object.entries(KNOWN_DANGLING)) {
    assert.ok(quoted.has(name), `${JSON.stringify(name)} is still quoted; remove it from KNOWN_DANGLING`);
    assert.ok(sources.find(([n]) => n === file)?.[1].includes(`"${name}"`), `${JSON.stringify(name)} is in ${file}`);
    const resolves =
      guidanceLines.some((l) => /^#{2,3} /.test(l) && l.replace(/^#+ /, "") === name) ||
      guidance.includes(`**${name}.**`);
    assert.ok(!resolves, `${JSON.stringify(name)} now names a heading or bold item; remove it from KNOWN_DANGLING`);
  }
  for (const name of quoted) {
    if (name in KNOWN_DANGLING) continue;
    const headings = guidanceLines.filter((l) => /^#{2,3} /.test(l) && l.replace(/^#+ /, "") === name).length;
    const bold = guidance.split(`**${name}.**`).length - 1;
    assert.ok(
      (headings === 1 && bold === 0) || (headings === 0 && bold === 1),
      `${JSON.stringify(name)} is exactly one heading or one bold item (headings ${headings}, bold items ${bold})`,
    );
  }
});
