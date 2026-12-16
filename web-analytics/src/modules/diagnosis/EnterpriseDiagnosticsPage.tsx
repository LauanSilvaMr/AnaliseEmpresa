import { DiagnosticoPainel } from './painel/DiagnosticoPainel';

export default function EnterpriseDiagnosticsPage({ session }: { session: any }) {
  return <DiagnosticoPainel session={session} />;
}
