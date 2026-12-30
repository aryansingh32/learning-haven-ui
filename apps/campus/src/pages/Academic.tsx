import { useParams } from 'react-router-dom';
import { PageHeader } from '@/components/common';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useOrg } from '@/context/CampusContext';
import { BatchesTab } from '@/components/academic/BatchesTab';
import { CurriculumTab } from '@/components/academic/CurriculumTab';
import { ClassGroupsTab, FacultyAssignmentsTab } from '@/components/academic/GroupsFacultyTab';
import { HierarchyTab } from '@/components/academic/HierarchyTab';
import { MembersTab } from '@/components/academic/MembersTab';
import { ProfileTab } from '@/components/academic/ProfileTab';
import { YearsTab } from '@/components/academic/YearsTab';

export default function Academic() {
  const { orgId } = useParams();
  const { can } = useOrg(orgId);

  if (!orgId) return null;

  const canManageOrg = can('org.manage');
  const canManageBatches = can('batches.manage') || canManageOrg;
  const canManageMembers = can('members.manage');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Academic structure"
        description="Configure your institution profile, campuses, department hierarchy, academic years, programs, subjects, batch promotions, class groups, faculty mappings, and individual roster invites."
        docsSection="lifecycle"
      />

      <Tabs defaultValue="profile" className="w-full space-y-4">
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <TabsList className="inline-flex h-auto min-h-11 w-max flex-nowrap justify-start gap-1 p-1">
            <TabsTrigger value="profile" className="min-h-10 shrink-0 whitespace-nowrap px-3">Profile</TabsTrigger>
            <TabsTrigger value="hierarchy" className="min-h-10 shrink-0 whitespace-nowrap px-3">Campuses &amp; Depts</TabsTrigger>
            <TabsTrigger value="years" className="min-h-10 shrink-0 whitespace-nowrap px-3">Years</TabsTrigger>
            <TabsTrigger value="curriculum" className="min-h-10 shrink-0 whitespace-nowrap px-3">Programs &amp; Subjects</TabsTrigger>
            <TabsTrigger value="batches" className="min-h-10 shrink-0 whitespace-nowrap px-3">Batches</TabsTrigger>
            <TabsTrigger value="groups" className="min-h-10 shrink-0 whitespace-nowrap px-3">Groups</TabsTrigger>
            <TabsTrigger value="faculty" className="min-h-10 shrink-0 whitespace-nowrap px-3">Faculty</TabsTrigger>
            <TabsTrigger value="members" className="min-h-10 shrink-0 whitespace-nowrap px-3">Roster</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="profile">
          <ProfileTab orgId={orgId} canManage={canManageOrg} />
        </TabsContent>
        <TabsContent value="hierarchy">
          <HierarchyTab orgId={orgId} canManage={canManageBatches} />
        </TabsContent>
        <TabsContent value="years">
          <YearsTab orgId={orgId} canManage={canManageBatches} canUnarchive={canManageOrg} />
        </TabsContent>
        <TabsContent value="curriculum">
          <CurriculumTab orgId={orgId} canManage={canManageBatches} />
        </TabsContent>
        <TabsContent value="batches">
          <BatchesTab orgId={orgId} canManage={canManageBatches} />
        </TabsContent>
        <TabsContent value="groups">
          <ClassGroupsTab orgId={orgId} canManage={canManageBatches} />
        </TabsContent>
        <TabsContent value="faculty">
          <FacultyAssignmentsTab orgId={orgId} canManage={canManageBatches} />
        </TabsContent>
        <TabsContent value="members">
          <MembersTab orgId={orgId} canManage={canManageMembers} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
