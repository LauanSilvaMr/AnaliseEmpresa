import test from "node:test";
import assert from "node:assert/strict";
import {
  validateQuestionnaire,
  validateAnswers,
} from "../shared/questionnaire.mjs";
const schema = {
  sections: [
    {
      id: "s",
      title: "Empresa",
      questions: [
        {
          id: "kind",
          label: "Tipo",
          type: "singleChoice",
          options: ["sim", "não"],
          required: true,
        },
        {
          id: "amount",
          label: "Valor",
          type: "percentage",
          required: true,
          condition: { questionId: "kind", equals: "sim" },
        },
      ],
    },
  ],
};
test("schema supports declarative conditional required answers", () => {
  assert.deepEqual(validateQuestionnaire(schema), schema);
  assert.deepEqual(validateAnswers(schema, { kind: "não" }), { kind: "não" });
  assert.throws(() => validateAnswers(schema, { kind: "sim" }), /amount/);
  assert.throws(
    () => validateAnswers(schema, { kind: "sim", amount: 101 }),
    /amount/,
  );
});
test("unknown ids, unknown types and executable conditions rejected", () => {
  assert.throws(() =>
    validateAnswers(schema, { kind: "sim", amount: 2, admin: true }),
  );
  assert.throws(() =>
    validateQuestionnaire({
      sections: [
        {
          id: "s",
          title: "x",
          questions: [{ id: "x", label: "X", type: "eval" }],
        },
      ],
    }),
  );
  assert.throws(() =>
    validateQuestionnaire({
      sections: [
        {
          id: "s",
          title: "x",
          questions: [
            { id: "x", label: "X", type: "texto", condition: "eval()" },
          ],
        },
      ],
    }),
  );
});
test("choice/date/number/contact/upload validation", () => {
  for (const [type, value] of [
    ["date", "2026-02-31"],
    ["number", "2"],
    ["contact", { email: "broken" }],
    ["upload", "../../secret"],
  ]) {
    const s = {
      sections: [
        {
          id: "s",
          title: "s",
          questions: [{ id: "q", label: "q", type, required: true }],
        },
      ],
    };
    assert.throws(() => validateAnswers(s, { q: value }));
  }
});
test("draft partial validation still rejects malformed provided values", () => {
  assert.deepEqual(validateAnswers(schema, {}, { partial: true }), {});
  assert.throws(() =>
    validateAnswers(schema, { kind: "invalid" }, { partial: true }),
  );
});
test("reserved prototype ids and empty contacts cannot become valid answers", () => {
  assert.throws(
    () => validateQuestionnaire({ sections: [null] }),
    (e) => e.status === 400,
  );
  assert.throws(() =>
    validateQuestionnaire({
      sections: [
        {
          id: "s",
          title: "S",
          questions: [{ id: "__proto__", label: "Q", type: "contact" }],
        },
      ],
    }),
  );
  assert.throws(() =>
    validateAnswers(
      {
        sections: [
          {
            id: "s",
            title: "S",
            questions: [
              { id: "q", label: "Q", type: "contact", required: true },
            ],
          },
        ],
      },
      { q: {} },
    ),
  );
});
