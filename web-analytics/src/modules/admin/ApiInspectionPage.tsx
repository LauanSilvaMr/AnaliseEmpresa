import { useEffect, useRef, useState } from "react";
import {
  AdminPage,
  Panel,
  Notice,
  adminRequest,
  canAdminAction,
  diagnosticJson,
  reauthenticate,
  useResource,
  type AdminPageProps,
} from "./shared";
// Editor de metodologia legado (propostas, simulação e ativação) reaproveitado sem alterar o
// dashboard Metodologia protegido. Só aparece nesta seção técnica recolhível.
import { renderMethodologyEditor } from "../../../../frontend/src/admin/methodology-editor.js";
const resources = [
  ["Metodologias DISEC (/api/disec/methods)", "/api/disec/methods"],
  ["Banco PostgreSQL + TLS + RLS", "/api/environment/database"],
  [
    "Saúde Operacional (/api/environment/operations)",
    "/api/environment/operations",
  ],
  ["APIs e Integrações Oficiais", "/api/environment/integrations"],
  ["Indicadores de Cadastro & Ativação", "/api/identity/registration-metrics"],
];
function TechnicalResource({
  title,
  path,
  revision,
}: {
  title: string;
  path: string;
  revision: number;
}) {
  const resource = useResource(path, revision);
  return (
    <Panel title={title}>
      <Notice {...resource} />
      {resource.data && (
        <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded border border-[#E1EAE6] bg-[#F1F5F3] p-3 text-sm">
          {diagnosticJson(resource.data)}
        </pre>
      )}
      {!resource.loading && !resource.error && !resource.data && (
        <p>Sem dados disponíveis.</p>
      )}
    </Panel>
  );
}
/**
 * Ferramentas técnicas de metodologia (paridade com o antigo MethodsArea): proposta, simulação de
 * impacto, simulação da carteira e ativação com justificativa e reautenticação. Cada ação continua
 * exigindo a permissão correspondente no servidor; a interface apenas as oferece quando permitidas.
 */
function FerramentasMetodologia({ revision, session }: { revision: number; session: any }) {
  const ref = useRef<HTMLDivElement>(null);
  const resource = useResource("/api/disec/methods", revision);
  const data = resource.data;
  // Permissões como booleanos: uma nova sessão de mesmo conteúdo não recria o editor (perderia rascunho).
  const simula = canAdminAction(session, "methodology.simulate");
  const carteira = simula && canAdminAction(session, "methodology.read") && canAdminAction(session, "reports.read");
  const editavel = canAdminAction(session, "methodology.manage") && canAdminAction(session, "criteria.manage");
  const recarregar = resource.reload;
  useEffect(() => {
    const root = ref.current;
    if (!root || !data) return;
    root.replaceChildren();
    renderMethodologyEditor({
      root,
      initial: data.initial,
      versions: data.items ?? [],
      editable: editavel,
      simulate: simula ? (config: unknown, notes: unknown) => adminRequest("/api/disec/simulate", { config, notes }) : null,
      simulatePortfolio: carteira ? (body: unknown) => adminRequest("/api/disec/simulate-portfolio", body) : null,
      activate: editavel
        ? async ({ config, baseVersion, reason, password }: { config: unknown; baseVersion: number; reason: string; password: string }) => {
            await reauthenticate(password);
            await adminRequest("/api/disec/methods", { config, baseVersion, reason });
            recarregar();
          }
        : null,
    });
  }, [data, simula, carteira, editavel, recarregar]);
  return (
    <details className="rounded border border-[#D5E2DD] bg-white p-4">
      <summary className="cursor-pointer text-sm font-semibold">Ferramentas de metodologia (técnico)</summary>
      <div className="mt-4">
        <Notice {...resource} />
        {!resource.loading && !resource.error && !data && <p>Sem dados disponíveis.</p>}
        <div ref={ref} />
      </div>
    </details>
  );
}

export default function ApiInspectionPage({ session }: AdminPageProps) {
  const [revision, setRevision] = useState(0);
  return (
    <AdminPage
      title="Inspeção Técnica — API"
      onRefresh={() => setRevision((value) => value + 1)}
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {resources.map(([title, path]) => (
          <TechnicalResource
            key={path}
            title={title}
            path={path}
            revision={revision}
          />
        ))}
      </div>
      {canAdminAction(session, "methodology.read") && (
        <div className="mt-4">
          <FerramentasMetodologia revision={revision} session={session} />
        </div>
      )}
    </AdminPage>
  );
}
