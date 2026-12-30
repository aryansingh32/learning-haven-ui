import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { Permission } from '@/api/types';
import { EmptyState, ErrorNote, PageHeader } from '@/components/common';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useOrg } from '@/context/CampusContext';
import { AnswerKeysTab } from '@/components/results/AnswerKeysTab';
import { ExamResultsTab } from '@/components/results/ExamResultsTab';
import { GradeScalesTab } from '@/components/results/GradeScalesTab';
import { MarksheetsExportsTab } from '@/components/results/MarksheetsExportsTab';
import { ObjectionsTab } from '@/components/results/ObjectionsTab';
import { ReevaluationsTab } from '@/components/results/ReevaluationsTab';
import { ResultsSkeleton } from '@/components/results/ResultsPrimitives';
import { SemesterGpaTab } from '@/components/results/SemesterGpaTab';
import { WithholdScheduleTab } from '@/components/results/WithholdScheduleTab';
import type { ResultsOptions } from '@/components/results/types';

type TabKey =
  | 'scales'
  | 'exam-results'
  | 'gpa'
  | 'withhold'
  | 'keys'
  | 'objections'
  | 'reevals'
  | 'marksheets';

export default function ResultsHub() {
  const { orgId } = useParams();
  const { membership, can } = useOrg(orgId);
  const [tab, setTab] = useState<TabKey>('exam-results');
  const [assignmentId, setAssignmentId] = useState('');
  const [marksheetTarget, setMarksheetTarget] = useState<{ studentId: string; semesterId: string } | null>(null);

  const hasPerm = (p: string) => Boolean(membership?.permissions.includes(p as Permission));
  const canRead =
    can('reports.view') || can('assessments.grade') || can('assessments.create') || hasPerm('audit.view') || can('org.manage');
  const canGrade = can('assessments.grade') || can('assessments.create') || can('org.manage');
  const canWriteScales = can('org.manage') || can('assessments.create');
  const canPublish = can('assessments.create') || can('org.manage');
  const canExport = can('reports.export');

  const options = useQuery({
    queryKey: ['results-options', orgId],
    queryFn: () => api<ResultsOptions>(`/orgs/${orgId}/results/options`),
    enabled: Boolean(orgId) && canRead,
  });

  if (!orgId) {
    return <EmptyState title="Select a college">Open a college workspace to manage results, grading, and objections.</EmptyState>;
  }

  if (!canRead) {
    return (
      <div className="min-w-0">
        <PageHeader
          title="Results & Marksheets"
          description="Grade scales, exam results, SGPA/CGPA, withheld records, answer keys, objections, and marksheets."
        />
        <EmptyState title="Access restricted">
          You need reporting, grading, assessment authoring, or audit permissions to open Results &amp; Marksheets.
        </EmptyState>
      </div>
    );
  }

  const effectiveAssignmentId = assignmentId || options.data?.assignments[0]?.id || '';

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        title="Results & Marksheets"
        description="Manage institutional grade scales, compute marks and SGPA/CGPA, schedule publication, record immutable key amendments, resolve objections, and export official statements."
        docsSection="lifecycle"
      />

      {options.isLoading ? (
        <ResultsSkeleton />
      ) : options.error ? (
        <ErrorNote error={options.error} onRetry={() => void options.refetch()} />
      ) : (
        <Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)} className="min-w-0 space-y-4">
          <div className="-mx-1 overflow-x-auto px-1 pb-1 print:hidden sm:overflow-visible">
            <TabsList className="inline-flex h-auto min-h-11 w-max flex-nowrap justify-start gap-1 p-1 sm:w-full sm:flex-wrap">
              <TabsTrigger value="scales" className="min-h-10 px-3">Grade Scales</TabsTrigger>
              <TabsTrigger value="exam-results" className="min-h-10 px-3">Exam Results</TabsTrigger>
              <TabsTrigger value="gpa" className="min-h-10 px-3">Semester GPA</TabsTrigger>
              <TabsTrigger value="withhold" className="min-h-10 px-3">Withheld &amp; Schedule</TabsTrigger>
              <TabsTrigger value="keys" className="min-h-10 px-3">Answer Keys</TabsTrigger>
              <TabsTrigger value="objections" className="min-h-10 px-3">Objections</TabsTrigger>
              <TabsTrigger value="reevals" className="min-h-10 px-3">Re-evaluations</TabsTrigger>
              <TabsTrigger value="marksheets" className="min-h-10 px-3">Marksheets</TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="scales" className="min-w-0">
            <GradeScalesTab orgId={orgId} canWrite={canWriteScales} />
          </TabsContent>

          <TabsContent value="exam-results" className="min-w-0">
            <ExamResultsTab
              orgId={orgId}
              options={options.data!}
              assignmentId={effectiveAssignmentId}
              onAssignmentChange={setAssignmentId}
              canGrade={canGrade}
            />
          </TabsContent>

          <TabsContent value="gpa" className="min-w-0">
            <SemesterGpaTab
              orgId={orgId}
              options={options.data!}
              canGrade={canGrade}
              onInspectMarksheet={(studentId, semesterId) => {
                setMarksheetTarget({ studentId, semesterId });
                setTab('marksheets');
              }}
            />
          </TabsContent>

          <TabsContent value="withhold" className="min-w-0">
            <WithholdScheduleTab
              orgId={orgId}
              options={options.data!}
              assignmentId={effectiveAssignmentId}
              onAssignmentChange={setAssignmentId}
              canGrade={canGrade}
              canPublish={canPublish}
            />
          </TabsContent>

          <TabsContent value="keys" className="min-w-0">
            <AnswerKeysTab
              orgId={orgId}
              options={options.data!}
              assignmentId={effectiveAssignmentId}
              onAssignmentChange={setAssignmentId}
              canGrade={canGrade}
            />
          </TabsContent>

          <TabsContent value="objections" className="min-w-0">
            <ObjectionsTab
              orgId={orgId}
              options={options.data!}
              assignmentId={effectiveAssignmentId}
              onAssignmentChange={setAssignmentId}
              canGrade={canGrade}
            />
          </TabsContent>

          <TabsContent value="reevals" className="min-w-0">
            <ReevaluationsTab
              orgId={orgId}
              options={options.data!}
              assignmentId={effectiveAssignmentId}
              onAssignmentChange={setAssignmentId}
              canGrade={canGrade}
            />
          </TabsContent>

          <TabsContent value="marksheets" className="min-w-0">
            <MarksheetsExportsTab
              orgId={orgId}
              options={options.data!}
              assignmentId={effectiveAssignmentId}
              onAssignmentChange={setAssignmentId}
              canExport={canExport}
              initialStudentId={marksheetTarget?.studentId}
              initialSemesterId={marksheetTarget?.semesterId}
            />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
