import { useState } from "react";
import { Field, Facts, Notice, Panel, inputClass, useResource } from "./shared";
export default function RegistrationMetrics() {
  const [days, setDays] = useState("30");
  const resource = useResource(
    "/api/identity/registration-metrics?days=" + days,
  );
  return (
    <Panel title="Identidade e cadastro">
      <Field label="Período das solicitações">
        <select
          className={inputClass}
          value={days}
          onChange={(event) => setDays(event.target.value)}
        >
          {["7", "30", "90"].map((value) => (
            <option key={value} value={value}>
              Últimos {value} dias
            </option>
          ))}
        </select>
      </Field>
      <p className="text-sm">
        Primeira solicitação no período selecionado; situação atual dos
        cadastros. Convites administrativos e contas legadas ficam fora desta
        coorte. O estado global das contas inclui as legadas e independe do
        período.
      </p>
      <Notice {...resource} />
      {resource.data && <Facts value={resource.data} />}
      <p className="text-sm">
        Conclusão significa credencial e consentimento registrados. Aprovação e
        permissões são decisões separadas. O tempo de aprovação começa na
        conclusão do cadastro.
      </p>
    </Panel>
  );
}
