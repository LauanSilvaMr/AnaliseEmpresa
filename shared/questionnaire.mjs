export const QUESTION_TYPES = [
  "texto",
  "longText",
  "number",
  "percentage",
  "date",
  "singleChoice",
  "multipleChoice",
  "scale",
  "contact",
  "upload",
];
const object = (v) => v && typeof v === "object" && !Array.isArray(v);
const fail = (m) => {
  const e = new Error(m);
  e.status = 400;
  e.code = "INVALID_QUESTIONNAIRE";
  throw e;
};
const str = (v, n = 200) =>
  typeof v === "string" && v.trim().length > 0 && v.length <= n;
const id = (v) =>
  typeof v === "string" &&
  /^[A-Za-z0-9_-]{1,80}$/.test(v) &&
  !["__proto__", "constructor", "prototype"].includes(v);
export function validateQuestionnaire(schema) {
  if (
    !object(schema) ||
    !Array.isArray(schema.sections) ||
    !schema.sections.length ||
    schema.sections.length > 50
  )
    fail("Seções inválidas.");
  const ids = new Set(),
    sections = new Set(),
    questions = [];
  for (const s of schema.sections) {
    if (
      !object(s) ||
      !id(s.id) ||
      sections.has(s.id) ||
      !str(s.title) ||
      !Array.isArray(s.questions)
    )
      fail("Seção inválida.");
    sections.add(s.id);
    for (const q of s.questions) {
      if (
        !object(q) ||
        !id(q.id) ||
        ids.has(q.id) ||
        !str(q.label) ||
        !QUESTION_TYPES.includes(q.type)
      )
        fail("Pergunta inválida.");
      ids.add(q.id);
      questions.push(q);
      if (q.required !== undefined && typeof q.required !== "boolean")
        fail("required inválido.");
      if (
        ["singleChoice", "multipleChoice"].includes(q.type) &&
        (!Array.isArray(q.options) ||
          !q.options.length ||
          q.options.length > 100 ||
          q.options.some((o) => !str(o)) ||
          new Set(q.options).size !== q.options.length)
      )
        fail("Opções inválidas.");
      for (const p of ["min", "max"])
        if (q[p] !== undefined && !Number.isFinite(q[p]))
          fail("Limite inválido.");
      if (q.min !== undefined && q.max !== undefined && q.min > q.max)
        fail("Limites invertidos.");
    }
  }
  if (questions.length > 500) fail("Muitas perguntas.");
  const seen = new Set();
  for (const q of questions) {
    if (q.condition !== undefined) {
      const c = q.condition;
      if (
        !object(c) ||
        Object.keys(c).some((k) => !["questionId", "equals"].includes(k)) ||
        !seen.has(c.questionId) ||
        !Object.hasOwn(c, "equals") ||
        !["string", "number", "boolean"].includes(typeof c.equals)
      )
        fail("Condição deve referenciar pergunta anterior e equals literal.");
    }
    seen.add(q.id);
  }
  return schema;
}
export function validateAnswers(schema, answers, { partial = false } = {}) {
  validateQuestionnaire(schema);
  if (!object(answers)) fail("Respostas inválidas.");
  const qs = schema.sections.flatMap((s) => s.questions),
    known = new Set(qs.map((q) => q.id));
  if (Object.keys(answers).some((k) => !known.has(k)))
    fail("Resposta desconhecida.");
  const clean = {};
  for (const q of qs) {
    const active =
      !q.condition || clean[q.condition.questionId] === q.condition.equals;
    const v = answers[q.id];
    if (!active) {
      if (v !== undefined && v !== null && v !== "")
        fail(`${q.id}: pergunta não disponível.`);
      continue;
    }
    if (
      v === undefined ||
      v === null ||
      v === "" ||
      (Array.isArray(v) && !v.length)
    ) {
      if (q.required && !partial) fail(`${q.id}: obrigatório.`);
      continue;
    }
    let valid = false;
    switch (q.type) {
      case "texto":
      case "longText":
        valid =
          typeof v === "string" &&
          v.length <= (q.type === "texto" ? 1000 : 20000);
        break;
      case "number":
      case "percentage":
      case "scale":
        valid =
          typeof v === "number" &&
          Number.isFinite(v) &&
          v >= (q.min ?? (q.type === "percentage" ? 0 : -Infinity)) &&
          v <= (q.max ?? (q.type === "percentage" ? 100 : Infinity));
        break;
      case "date":
        valid =
          typeof v === "string" &&
          /^\d{4}-\d{2}-\d{2}$/.test(v) &&
          Number.isFinite(Date.parse(v)) &&
          new Date(v).toISOString().slice(0, 10) === v;
        break;
      case "singleChoice":
        valid = q.options.includes(v);
        break;
      case "multipleChoice":
        valid =
          Array.isArray(v) &&
          new Set(v).size === v.length &&
          v.every((x) => q.options.includes(x));
        break;
      case "contact":
        valid =
          object(v) &&
          Object.keys(v).length > 0 &&
          Object.keys(v).every((k) => ["name", "email", "phone"].includes(k)) &&
          Object.values(v).some((x) => typeof x === "string" && x.trim()) &&
          Object.values(v).every(
            (x) => typeof x === "string" && x.length <= 200,
          ) &&
          (!v.email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email));
        break;
      case "upload":
        valid =
          typeof v === "string" &&
          /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
            v,
          );
        break;
    }
    if (!valid) fail(`${q.id}: resposta inválida.`);
    clean[q.id] = v;
  }
  return clean;
}
