// Restricted declarative conditions; no code execution or expressions supplied by users.
export const questionTypes = Object.freeze([
  "short",
  "long",
  "number",
  "percentage",
  "date",
  "single",
  "multiple",
  "scale",
  "contact",
  "upload",
]);
const fail = (message) => {
  throw new Error(message);
};
const idOK = (value) =>
  typeof value === "string" && /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(value);
export function validateQuestionnaire(input) {
  const form = structuredClone(input);
  if (
    !form ||
    typeof form.title !== "string" ||
    !form.title.trim() ||
    form.title.length > 200 ||
    !Array.isArray(form.sections) ||
    form.sections.length < 1 ||
    form.sections.length > 30
  )
    fail("INVALID_FORM");
  const questions = form.sections.flatMap((s) => {
    if (
      !idOK(s.id) ||
      typeof s.title !== "string" ||
      s.title.length > 200 ||
      !Array.isArray(s.questions) ||
      s.questions.length > 100
    )
      fail("INVALID_SECTION");
    return s.questions;
  });
  if (
    questions.length > 200 ||
    new Set(questions.map((q) => q.id)).size !== questions.length ||
    new Set(form.sections.map((s) => s.id)).size !== form.sections.length
  )
    fail("DUPLICATE_OR_EXCESS_QUESTIONS");
  const all = new Map(questions.map((q) => [q.id, q]));
  for (const q of questions) {
    if (
      !idOK(q.id) ||
      !questionTypes.includes(q.type) ||
      typeof q.label !== "string" ||
      !q.label.trim() ||
      q.label.length > 500 ||
      typeof q.required !== "boolean"
    )
      fail("INVALID_QUESTION");
    if (
      ["single", "multiple"].includes(q.type) &&
      (!Array.isArray(q.options) ||
        q.options.length < 2 ||
        q.options.length > 100 ||
        q.options.some((o) => typeof o !== "string" || !o || o.length > 200) ||
        new Set(q.options).size !== q.options.length)
    )
      fail("INVALID_OPTIONS");
    if (
      ["number", "percentage", "scale"].includes(q.type) &&
      ((q.min !== undefined && !Number.isFinite(q.min)) ||
        (q.max !== undefined && !Number.isFinite(q.max)) ||
        (q.min !== undefined && q.max !== undefined && q.min > q.max))
    )
      fail("INVALID_RANGE");
    if (q.when) {
      const parent = all.get(q.when.question);
      if (
        !parent ||
        parent.id === q.id ||
        !["equals", "includes"].includes(q.when.op) ||
        typeof q.when.value !== "string" ||
        !["single", "multiple"].includes(parent.type) ||
        !parent.options.includes(q.when.value) ||
        (parent.type === "multiple"
          ? q.when.op !== "includes"
          : q.when.op !== "equals")
      )
        fail("INVALID_CONDITION");
    }
  }
  const visit = (q, path = new Set()) => {
    if (path.has(q.id)) fail("CONDITION_CYCLE");
    if (q.when) visit(all.get(q.when.question), new Set([...path, q.id]));
  };
  questions.forEach((q) => visit(q));
  return form;
}
export function visibleQuestions(form, answers = {}) {
  validateQuestionnaire(form);
  const all = new Map(
    form.sections.flatMap((s) => s.questions).map((q) => [q.id, q]),
  );
  const visible = (q) =>
    !q.when ||
    (visible(all.get(q.when.question)) &&
      (q.when.op === "equals"
        ? answers[q.when.question] === q.when.value
        : Array.isArray(answers[q.when.question]) &&
          answers[q.when.question].includes(q.when.value)));
  return [...all.values()].filter(visible);
}
export function validateAnswers(
  input,
  answers,
  final = false,
  attachments = [],
) {
  const form = validateQuestionnaire(input);
  if (
    !answers ||
    typeof answers !== "object" ||
    Array.isArray(answers) ||
    Object.keys(answers).length > 200
  )
    fail("INVALID_ANSWERS");
  const all = form.sections.flatMap((s) => s.questions),
    visible = visibleQuestions(form, answers),
    clean = {};
  if (Object.keys(answers).some((id) => !all.some((q) => q.id === id)))
    fail("UNKNOWN_ANSWER");
  // Hidden answers are discarded explicitly; never counted as evidence or mandatory answers.
  for (const q of visible) {
    const v = answers[q.id],
      absent =
        v === undefined ||
        v === null ||
        (typeof v === 'string' && !v.trim()) ||
        (Array.isArray(v) && !v.length);
    if (absent) {
      if (final && q.required) fail("REQUIRED:" + q.id);
      continue;
    }
    if (
      ["short", "long", "contact"].includes(q.type) &&
      (typeof v !== "string" || v.length > (q.type === "long" ? 10000 : 500))
    )
      fail("INVALID_TEXT:" + q.id);
    if (
      ["number", "percentage", "scale"].includes(q.type) &&
      (typeof v !== "number" ||
        !Number.isFinite(v) ||
        v < (q.min ?? (q.type === "percentage" ? 0 : -Infinity)) ||
        v > (q.max ?? (q.type === "percentage" ? 100 : Infinity)))
    )
      fail("INVALID_NUMBER:" + q.id);
    if (
      q.type === "date" &&
      (typeof v !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(v) ||
        !Number.isFinite(Date.parse(v)) ||
        new Date(v).toISOString().slice(0, 10) !== v)
    )
      fail("INVALID_DATE:" + q.id);
    if (q.type === "single" && !q.options.includes(v))
      fail("INVALID_OPTION:" + q.id);
    if (
      q.type === "multiple" &&
      (!Array.isArray(v) ||
        new Set(v).size !== v.length ||
        v.some((o) => !q.options.includes(o)))
    )
      fail("INVALID_OPTIONS:" + q.id);
    if (
      q.type === "upload" &&
      (!Array.isArray(v) ||
        v.length > 10 ||
        v.some(
          (id) =>
            !attachments.some(
              (a) =>
                a.id === id && a.questionId === q.id && a.state === "CLEAN",
            ),
        ))
    )
      fail("INVALID_ATTACHMENT:" + q.id);
    clean[q.id] = v;
  }
  return clean;
}
