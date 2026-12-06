import { ChildDiagnosticHub } from '../../components/ChildDiagnosticHub';
export default function EnterpriseDiagnosticsPage({ session }: { session: any }) {
  return <main className="p-4 lg:p-6" data-dashboard="diagnostico"><ChildDiagnosticHub session={session} timezone="America/Fortaleza" /></main>;
}
