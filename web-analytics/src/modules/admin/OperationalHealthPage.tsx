import { useState } from "react";

import {
  AdminPage,
  Panel,
  Notice,
  Facts,
  useResource,
  type AdminPageProps,
} from "./shared";
function HealthArea({ revision }: { revision: number }) {
  const endpoints = [
    ["API e autenticação", "/api/health"],
    ["Saúde operacional", "/api/environment/operations"],
    ["Segurança e PostgreSQL", "/api/environment/database"],
    ["Motor Go", "/api/analytics/go-runtime"],
    ["Comunicações institucionais", "/api/communication/operations"],
  ];
  return (
    <div className="space-y-4">
      {endpoints.map(([title, path]) => (
        <DiagnosticResource
          key={path}
          title={title}
          path={path}
          revision={revision}
        />
      ))}
    </div>
  );
}
function DiagnosticResource({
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
      {resource.data && <Facts value={resource.data} />}
    </Panel>
  );
}

export default function OperationalHealthPage(props: AdminPageProps) {
  const [revision, setRevision] = useState(0);
  return (
    <AdminPage
      title="Diagnóstico e Saúde"
      onRefresh={() => setRevision((n) => n + 1)}
    >
      <HealthArea revision={revision} />
    </AdminPage>
  );
}
