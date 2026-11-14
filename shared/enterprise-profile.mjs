import { normalizePhone } from "./input-masks.mjs";
// Shared field catalog; document identity and registry evidence are intentionally immutable here.
export const profileFields = Object.freeze({
  name: { label: "Nome da empresa", max: 80, required: true },
  city: { label: "Cidade", max: 80, required: true },
  sector: { label: "Setor", max: 80, required: true },
  legalName: { label: "Razão social", max: 160 },
  contactName: { label: "Responsável", max: 100, required: true },
  contactRole: { label: "Cargo do responsável", max: 100 },
  email: { label: "E-mail", max: 160, type: "email", required: true },
  phone: { label: "Telefone", max: 30, type: "tel" },
  website: { label: "Site", max: 250, type: "url" },
  address: { label: "Endereço", max: 300 },
  postalCode: { label: "CEP", max: 9 },
  state: { label: "UF", max: 2 },
  foundationDate: { label: "Data de abertura", max: 10, type: "date" },
  stage: {
    label: "Estágio",
    max: 40,
    options: ["Ideação", "Validação", "Operação", "Tração", "Escala"],
    required: true,
  },
  summaryMode: { label: "Preenchimento da descrição", max: 20, options: ["DESCRIBED", "OMITTED"] },
  summary: {
    label: "Descrição da solução",
    max: 2000,
    min: 30,
    multiline: true,
  },
  technology: { label: "Tecnologia e maturidade", max: 4000, multiline: true },
  traction: { label: "Tração e clientes", max: 4000, multiline: true },
  team: { label: "Equipe e competências", max: 4000, multiline: true },
  regulatory: {
    label: "Regulatório e propriedade intelectual",
    max: 4000,
    multiline: true,
  },
  capital: { label: "Capital e financiamento", max: 4000, multiline: true },
  businessModel: { label: "Modelo de negócio", max: 4000, multiline: true },
  market: { label: "Mercado e público", max: 4000, multiline: true },
  verticals: { label: "Verticais", max: 2000, multiline: true },
  anchorSynergy: { label: "Sinergia com a âncora", max: 2000, multiline: true },
  susImpact: { label: "Impacto no SUS", max: 2000, multiline: true },
  persona: { label: "Persona", max: 2000, multiline: true },
  territory: { label: "Território", max: 2000, multiline: true },
  intention: { label: "Intenção declarada", max: 2000, multiline: true },
  agenda: { label: "Agenda e disponibilidade", max: 2000, multiline: true },
  decisionMaker: { label: "Decisor envolvido", max: 100 },
  secondaryContact: { label: "Contato adicional", max: 300 },
});
export function validateProfilePatch(input) {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    !Object.keys(input).length
  )
    throw Error("Informe os campos a atualizar.");
  const out = {};
  for (const [k, value] of Object.entries(input)) {
    const f = profileFields[k];
    if (
      !f ||
      typeof value !== "string" ||
      value.trim().length > f.max ||
      (f.required && !value.trim()) ||
      (value.trim() && f.min && value.trim().length < f.min)
    )
      throw Error("Revise o campo " + (f?.label || k) + ".");
    const v = value.trim();
    if (k === "email" && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))
      throw Error("E-mail inválido.");
    if (
      k === "phone" &&
      v &&
      (!/^\+?[\d ()-]{10,30}$/.test(v) || !normalizePhone(v))
    )
      throw Error("Telefone inválido.");
    if (k === "postalCode" && v && !/^\d{5}-?\d{3}$/.test(v))
      throw Error("CEP inválido.");
    if (
      k === "state" &&
      v &&
      !"AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO"
        .split(" ")
        .includes(v)
    )
      throw Error("UF inválida.");
    if (f.options && v && !f.options.includes(v))
      throw Error("Estágio inválido.");
    if (
      k === "foundationDate" &&
      v &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(v) ||
        !Number.isFinite(Date.parse(v)) ||
        new Date(v).toISOString().slice(0, 10) !== v ||
        v > new Date().toISOString().slice(0, 10))
    )
      throw Error("Data de abertura inválida.");
    if (k === "website" && v) {
      let u;
      try {
        u = new URL(v);
      } catch {}
      if (
        !u ||
        !["http:", "https:"].includes(u.protocol) ||
        u.username ||
        u.password
      )
        throw Error("Site inválido.");
    }
    out[k] = v;
  }
  if (out.summary === "" && out.summaryMode !== "OMITTED") throw Error("Selecione explicitamente não informar a descrição agora.");
  return out;
}
