const assert = require("node:assert/strict");

const gmail = require("../src/gmail.js");

const message = {
  id: "18f6",
  threadId: "thread-1",
  internalDate: String(Date.parse("2026-05-22T12:20:00Z")),
  snippet: "Thanks for applying. We would like to invite you to an interview next week.",
  payload: {
    headers: [
      { name: "Subject", value: "Product internship interview invitation" },
      { name: "From", value: "HR Team <hr@example.com>" },
      { name: "Date", value: "Fri, 22 May 2026 12:20:00 +0000" }
    ]
  }
};

const opportunity = gmail.buildOpportunity(message);
assert.equal(opportunity.id, "opp-gmail-18f6");
assert.equal(opportunity.gmailThreadId, "thread-1");
assert.equal(opportunity.source, "Gmail · HR Team");
assert.match(opportunity.title, /Product internship interview invitation/);

const quiet = gmail.buildOpportunity({
  id: "quiet",
  snippet: "The receipt is attached.",
  payload: {
    headers: [
      { name: "Subject", value: "Your order receipt" },
      { name: "From", value: "Store <noreply@example.com>" }
    ]
  }
});
assert.equal(quiet, null);

assert.equal(gmail.cleanSender('"王老师" <wang@example.edu>'), "王老师");
assert.equal(gmail.isOpportunityText("王老师回复 RA 沟通"), true);

console.log("gmail.test.cjs passed");
