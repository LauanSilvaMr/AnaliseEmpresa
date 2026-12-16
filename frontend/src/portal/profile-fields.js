// Mirror of shared/enterprise-profile.mjs, only for frontend controls. Server validation remains authoritative.
export const profileFields=Object.freeze({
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

export function profilePatch(profile,values){
 const patch={};
 for(const [key,value] of Object.entries(values))if(Object.hasOwn(profileFields,key)&&profile.fields?.[key]?.read&&profile.fields[key].write&&typeof value==='string'&&value.trim()!==String(profile.data?.[key]??'').trim())patch[key]=value.trim();
 return patch;
}
