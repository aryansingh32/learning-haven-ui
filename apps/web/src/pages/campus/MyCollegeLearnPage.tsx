import { BookOpen } from 'lucide-react';
import { EmptyState } from '@/components/shared';
import { CollegeCoursesSection } from '@/features/campus/CollegeCourses';
import { StudyMaterialsSection } from '@/features/campus/StudyMaterialsSection';
import { useCollegeContext } from './MyCollegeLayout';

export default function MyCollegeLearnPage() {
  const { courses, materials } = useCollegeContext();
  const bothEmpty =
    !courses.isLoading &&
    !courses.isError &&
    (courses.data?.length ?? 0) === 0 &&
    !materials.isLoading &&
    !materials.isError &&
    (materials.data?.length ?? 0) === 0;

  if (bothEmpty) {
    return (
      <EmptyState
        icon={<BookOpen className="h-5 w-5" aria-hidden="true" />}
        title="No college learning items yet"
        description="Assigned courses, reading links, and study notes from your faculty will appear here."
        actionLabel="Browse Forge courses"
        actionTo="/courses"
      />
    );
  }

  return (
    <div className="space-y-10">
      <CollegeCoursesSection courses={courses} showEmptyState={false} />
      <StudyMaterialsSection
        materials={materials.data}
        isLoading={materials.isLoading}
        isError={materials.isError}
        errorMessage={materials.error?.message}
        onRetry={() => void materials.refetch()}
        hideWhenEmpty={!materials.isLoading && !materials.isError && (courses.data?.length ?? 0) > 0}
      />
    </div>
  );
}
