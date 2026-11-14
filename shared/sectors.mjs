/**
 * GUIA DE LEITURA — shared/sectors.mjs
 * Função: Catálogo, pesquisa sem acentos e normalização dos setores de atuação.
 * Efeitos: Fornece opções e aceita nomes válidos de setores personalizados.
 * Manutenção: sectorNames, sinônimos de busca e limites; preservar normalização compartilhada com o
 *   cadastro.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
// Business sectors for discovery and registration; not an official CNAE classification.
export const sectorCollator = new Intl.Collator("pt-BR", {
  sensitivity: "base",
});
export const sectorNames = [
  "Acessibilidade e inclusão",
  "Administração pública",
  "Aeroespacial",
  "Agricultura e agronegócio",
  "Água e saneamento",
  "Alimentação e bebidas",
  "Análise de dados",
  "Arquitetura e urbanismo",
  "Artes e cultura",
  "Assistência social",
  "Automação industrial",
  "Automotivo e mobilidade",
  "Aviação e drones",
  "Beleza e cosméticos",
  "Bem-estar e qualidade de vida",
  "Biocombustíveis",
  "Bioinformática",
  "Biomateriais",
  "Biotecnologia",
  "Blockchain e Web3",
  "Cidades inteligentes",
  "Ciência e pesquisa",
  "Cibersegurança",
  "Comércio e varejo",
  "Comunicação e mídia",
  "Computação em nuvem",
  "Computação quântica",
  "Construção civil",
  "Consultoria e serviços empresariais",
  "Contabilidade",
  "Crédito e investimentos",
  "Defesa e segurança",
  "Diagnóstico e exames",
  "Direito e serviços jurídicos",
  "Dispositivos médicos",
  "Economia circular e reciclagem",
  "Economia criativa",
  "Educação e capacitação",
  "Eletrônica e semicondutores",
  "Embalagens",
  "Energia e eficiência energética",
  "Energias renováveis",
  "Engenharia",
  "Entretenimento e eventos",
  "Esportes e atividade física",
  "Estética e dermatologia",
  "Farmacêutico",
  "Finanças e pagamentos",
  "Florestas e biodiversidade",
  "Games e esportes eletrônicos",
  "Genética e genômica",
  "Gestão de resíduos",
  "Gestão hospitalar",
  "Gestão pública e governo digital",
  "Habitação e mercado imobiliário",
  "Hotelaria e hospedagem",
  "Indústria e manufatura",
  "Infraestrutura",
  "Inteligência artificial",
  "Internet das coisas",
  "Jurídico e conformidade",
  "Logística e cadeia de suprimentos",
  "Marketing e publicidade",
  "Materiais avançados",
  "Medicina de precisão",
  "Medtech",
  "Meio ambiente e clima",
  "Mineração",
  "Moda e indústria têxtil",
  "Nanotecnologia",
  "Nutrição e segurança alimentar",
  "Odontologia",
  "Óleo e gás",
  "Óptica e fotônica",
  "Papel e celulose",
  "Pecuária e produção animal",
  "Pesca e aquicultura",
  "Petróleo e petroquímica",
  "Produtos químicos",
  "Realidade virtual e aumentada",
  "Recursos humanos e trabalho",
  "Reabilitação e fisioterapia",
  "Robótica",
  "Saúde da mulher",
  "Saúde digital",
  "Saúde mental",
  "Saúde pública",
  "Segurança alimentar",
  "Segurança do trabalho",
  "Seguros",
  "Serviços profissionais",
  "Software e aplicativos",
  "Sustentabilidade e impacto social",
  "Terceiro Setor",
  "Organizações da sociedade civil",
  "Cooperativismo e economia solidária",
  "Filantropia e investimento social",
  "Tecnologia assistiva",
  "Tecnologia da informação",
  "Telecomunicações e conectividade",
  "Telemedicina",
  "Terapias e medicamentos",
  "Transporte e mobilidade urbana",
  "Turismo e viagens",
  "Veterinária e saúde animal",
].sort(sectorCollator.compare);
const aliases = {
  "Terceiro Setor": "ong ongs osc associacao fundacao sem fins lucrativos nonprofit terceiro setor",
  "Agricultura e agronegócio": "agtech agro agricultura agronegocio",
  "Saúde digital": "healthtech ehealth saude digital",
  Medtech: "tecnologia medica equipamentos hospitalares",
  Biotecnologia: "biotech life sciences ciencias da vida",
  "Educação e capacitação": "edtech ensino aprendizagem",
  "Finanças e pagamentos": "fintech banco banking",
  Seguros: "insurtech",
  "Direito e serviços jurídicos": "legaltech lawtech",
  "Gestão pública e governo digital": "govtech",
  "Comércio e varejo": "retailtech ecommerce e-commerce loja",
  "Habitação e mercado imobiliário": "proptech real estate imoveis",
  "Logística e cadeia de suprimentos": "logtech transporte supply chain",
  "Inteligência artificial": "ia ai machine learning aprendizado de maquina",
  "Internet das coisas": "iot sensores",
  "Recursos humanos e trabalho": "hrtech recrutamento rh",
  "Tecnologia da informação": "ti it informatica",
  "Energia e eficiência energética": "energytech cleantech",
  "Construção civil": "construtech",
  "Alimentação e bebidas": "foodtech alimentos",
  "Veterinária e saúde animal": "pettech pets animais",
  "Análise de dados": "analytics big data data science",
  Cibersegurança: "cybersecurity seguranca da informacao",
  "Software e aplicativos": "saas b2b b2c app plataformas",
};
export const foldSector = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
export function searchSectors(query) {
  const terms = foldSector(query).split(/\s+/).filter(Boolean);
  return sectorNames.filter((n) =>
    terms.every((t) => foldSector(n + " " + (aliases[n] || "")).includes(t)),
  );
}
export function normalizeSector(value) {
  if (typeof value !== "string") return null;
  const clean = value.trim().replace(/ +/g, " ");
  if (
    clean.length < 2 ||
    clean.length > 80 ||
    /[<>\x00-\x1f\x7f]/.test(clean) ||
    !/[\p{L}]/u.test(clean)
  )
    return null;
  return sectorNames.find((n) => foldSector(n) === foldSector(clean)) || clean;
}
export function filterSectorOptions(items = []) {
  return [
    "Todos os setores",
    ...[
      ...new Set([
        ...sectorNames,
        ...items.map((s) => s.sector).filter(Boolean),
      ]),
    ].sort(sectorCollator.compare),
  ];
}
