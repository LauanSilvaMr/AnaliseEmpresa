/**
 * Setores e segmentos do ADTIS. Dois setores: Saúde e Desenvolvimento tecnológico e inovação.
 * O segmento é a atividade da empresa dentro do setor (não o código CNAE da Receita).
 * Usado na Central de Análises (Dados), no cadastro "Adicionar startup" e no formulário do Diagnóstico.
 */
export const SETOR_SAUDE = "Saúde";
export const SETOR_DTI = "Desenvolvimento tecnológico e inovação";
export const SETORES_ADTIS = [SETOR_SAUDE, SETOR_DTI];

/** Segmentos por setor. Os da saúde são os mesmos do formulário do Diagnóstico Empresarial. */
export const SEGMENTOS_POR_SETOR = {
  [SETOR_SAUDE]: [
    "Medicamentos e insumos farmacêuticos (IFA)", "Biofármacos e princípios ativos", "Diagnóstico laboratorial e kits (IVD)",
    "Exames e testes rápidos", "Dispositivos e equipamentos médicos", "Materiais médico-hospitalares",
    "Hospital, clínica ou consultório", "Órteses, próteses e reabilitação", "Telessaúde e telemedicina",
    "Inteligência artificial em saúde", "Prontuário eletrônico e gestão em saúde", "Plataformas e aplicativos de saúde",
    "Atenção primária e saúde da família", "Saúde da comunidade e do território", "Organização social de saúde (ONG ou OSC)",
    "Educação e promoção da saúde", "Saúde mental e apoio social", "Biotecnologia em saúde", "Terapias avançadas e genômica",
    "Nanotecnologia em saúde", "Pesquisa e desenvolvimento em saúde", "Healthtech e inovação em saúde",
    "Nutrição, atividade física e prevenção",
    "Vacinas e imunobiológicos",
    "Pesquisa clínica e ensaios clínicos",
    "Medicina de precisão e diagnóstico molecular",
    "Bioinformática e biologia computacional em saúde",
    "Engenharia de tecidos e medicina regenerativa",
    "Biomateriais e bioimpressão 3D em saúde",
    "Biossensores e dispositivos vestíveis em saúde",
    "Robótica médica e cirurgia assistida",
    "Imagem médica e diagnóstico por imagem",
    "Tecnologias assistivas e acessibilidade em saúde",
    "Saúde da mulher e saúde materno-infantil",
    "Saúde da pessoa idosa e longevidade",
    "Oncologia e tecnologias para o cuidado do câncer",
    "Doenças raras e doenças negligenciadas",
    "Vigilância epidemiológica e inteligência em saúde",
    "Segurança do paciente e qualidade assistencial",
    "Gestão hospitalar e eficiência operacional",
    "Logística e rastreabilidade de produtos de saúde",
    "Segurança de dados e interoperabilidade em saúde",
    "Odontologia e tecnologias para saúde bucal",
    "Saúde ocupacional e saúde do trabalhador",
    "Cuidados domiciliares e monitoramento remoto",
    "Cuidados paliativos e tecnologias de cuidado",
    "Esterilização e controle de infecções",
    "Sustentabilidade e gestão de resíduos em saúde",
    "Simulação e treinamento de profissionais de saúde",
    "Acesso à saúde e inclusão de populações vulneráveis",
    "Outro segmento da saúde",
  ],
  [SETOR_DTI]: [
    "Software e plataformas digitais", "Inteligência artificial e ciência de dados", "Internet das coisas (IoT) e hardware",
    "Eletrônica e semicondutores", "Automação e robótica", "Novos materiais e nanotecnologia", "Biotecnologia (fora da saúde)",
    "Energia e tecnologias limpas", "Agrotecnologia (agtech)", "Cibersegurança", "Pesquisa, desenvolvimento e inovação (P&D&I)",
    "Ambiente de inovação (incubadora, aceleradora ou parque)", "Outro segmento tecnológico",
  ],
};
export const SEGMENTOS_ADTIS = Object.values(SEGMENTOS_POR_SETOR).flat();

const dobra = (v) => String(v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

/** Segmento conhecido (grafia oficial) ou "" — números (CNAE) e textos soltos não contam. */
export function segmentoDe(valor) {
  const d = dobra(valor);
  return d ? SEGMENTOS_ADTIS.find((s) => dobra(s) === d) ?? "" : "";
}

/** Setor ADTIS de um valor: o próprio setor, o setor do segmento ou, por palavras, a saúde. */
export function setorDe(valor) {
  const d = dobra(valor);
  if (!d) return "";
  const proprio = SETORES_ADTIS.find((s) => dobra(s) === d);
  if (proprio) return proprio;
  const seg = segmentoDe(valor);
  if (seg) return SETORES_ADTIS.find((s) => SEGMENTOS_POR_SETOR[s].includes(seg)) ?? "";
  if (/saude|health|medic|hospital|clinic|farma|diagnost|odonto|biofarm/.test(d)) return SETOR_SAUDE;
  if (/tecnolog|inovac|software|digital|dados|ia\b|iot|robot|automac|p&d|pesquisa/.test(d)) return SETOR_DTI;
  return "";
}

/** Segmentos do setor escolhido (todos, se nenhum). */
export const segmentosDoSetor = (setor) => SEGMENTOS_POR_SETOR[setor] ?? SEGMENTOS_ADTIS;
