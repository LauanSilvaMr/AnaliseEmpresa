import { PeopleGovernanceHub } from '../../components/PeopleGovernanceHub';
export default function PeopleInvitationsPage({ session }: { session: any }) {
  return <main className="p-4 lg:p-6" data-dashboard="people_governance"><PeopleGovernanceHub session={session} timezone="America/Fortaleza" /></main>;
}
