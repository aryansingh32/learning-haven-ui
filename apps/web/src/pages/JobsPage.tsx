import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApiQuery, useApiMutation } from '@/hooks/useApi';
import { api } from '@/services/api.svc';
import { Briefcase, Clock, ExternalLink, Bookmark, ChevronRight, GraduationCap, AlertCircle } from 'lucide-react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Skeleton } from '@/components/ui/skeleton';
import { ApprenticeshipOpportunities } from '@/features/apprenticeship/components/ApprenticeshipOpportunities';
import { PageHeader, EmptyState } from '@/components/shared';
import { usePageCms } from '@/hooks/usePageCms';
import { MOTION_DURATION, MOTION_EASE, SCALE_IN_PROPS } from '@/lib/motion';

type JobType = 'JOB' | 'INTERNSHIP' | 'HACKATHON' | 'SCHOLARSHIP';

interface JobAlert {
    id: string;
    title: string;
    company: string;
    type: JobType;
    apply_url: string;
    deadline: string | null;
    stipend: string | null;
    description: string | null;
    tags: string[];
    posted_at: string;
}

const TABS: { label: string; value: JobType | 'ALL' }[] = [
    { label: 'All', value: 'ALL' },
    { label: 'Jobs', value: 'JOB' },
    { label: 'Internships', value: 'INTERNSHIP' },
    { label: 'Hackathons', value: 'HACKATHON' },
    { label: 'Scholarships', value: 'SCHOLARSHIP' },
];

type JobsSection = 'opportunities' | 'apprenticeships';

export const JobsPage = () => {
    const [searchParams, setSearchParams] = useSearchParams();
    const section: JobsSection = searchParams.get('tab') === 'apprenticeships' ? 'apprenticeships' : 'opportunities';
    const [activeTab, setActiveTab] = useState<JobType | 'ALL'>('ALL');
    const [page, setPage] = useState(1);
    const reduce = useReducedMotion();
    const { content: careerCms } = usePageCms('careers_and_community', {
        jobsTitle: 'Opportunities',
        jobsDescription: 'Jobs, internships, hackathons, and apprenticeships curated for learners.',
    });
    // Bookmarks are synced server-side (public.job_bookmarks) so they survive
    // refresh and follow the user across devices.
    const { data: bookmarksResponse } = useApiQuery<any>(
        ['job-bookmarks'],
        '/user-jobs/bookmarks'
    );
    const [savedJobs, setSavedJobs] = useState<Record<string, boolean>>({});

    useEffect(() => {
        const bookmarks = bookmarksResponse?.data?.bookmarks || bookmarksResponse?.bookmarks;
        if (Array.isArray(bookmarks)) {
            setSavedJobs(Object.fromEntries(bookmarks.map((b: any) => [b.id, true])));
        }
    }, [bookmarksResponse]);

    const saveMutation = useApiMutation<any, { jobId: string; jobData: any }>(
        (variables) => api.post('/user-jobs/bookmarks', variables)
    );
    const unsaveMutation = useApiMutation<any, string>(
        (jobId) => api.delete(`/user-jobs/bookmarks/${jobId}`)
    );

    const typeQuery = activeTab === 'ALL' ? '' : `&type=${activeTab}`;

    const { data, isLoading, isError, refetch, isFetching } = useApiQuery<{ jobs: JobAlert[], total: number }>(
        ['jobs', activeTab, page],
        `/jobs?limit=20&page=${page}${typeQuery}`
    );

    const jobs = data?.jobs || [];
    const total = data?.total || 0;

    const toggleSave = (job: JobAlert, e: React.MouseEvent) => {
        e.preventDefault();
        const isSaved = !!savedJobs[job.id];
        setSavedJobs(prev => ({ ...prev, [job.id]: !isSaved }));
        if (isSaved) {
            unsaveMutation.mutateAsync(job.id).catch(() => {
                setSavedJobs(prev => ({ ...prev, [job.id]: true }));
            });
        } else {
            saveMutation.mutateAsync({ jobId: job.id, jobData: job }).catch(() => {
                setSavedJobs(prev => ({ ...prev, [job.id]: false }));
            });
        }
    };

    // Tinted with semantic Forge tokens so every badge stays >=4.5:1 in light and dark mode.
    const getBadgeColor = (type: JobType) => {
        switch (type) {
            case 'JOB': return 'bg-primary/10 text-primary';
            case 'INTERNSHIP': return 'bg-success/15 text-success-text';
            case 'HACKATHON': return 'bg-build/10 dark:bg-build/25 text-build dark:text-career';
            case 'SCHOLARSHIP': return 'bg-learn/20 text-reward-text';
            default: return 'bg-secondary text-foreground';
        }
    };

    const getDaysRemaining = (deadline: string | null) => {
        if (!deadline) return null;
        return Math.ceil((new Date(deadline).getTime() - new Date().getTime()) / (1000 * 3600 * 24));
    };

    const getTimeAgo = (dateStr: string) => {
        const days = Math.floor((new Date().getTime() - new Date(dateStr).getTime()) / (1000 * 3600 * 24));
        if (days === 0) return 'Posted today';
        if (days === 1) return 'Posted 1 day ago';
        return `Posted ${days} days ago`;
    };

    const formatType = (type: JobType) =>
        type.charAt(0) + type.slice(1).toLowerCase();

    return (
        <div className="w-full max-w-[1560px] mx-auto space-y-6 pb-12 md:pb-10">
            <PageHeader
                tone="career"
                icon={<Briefcase className="h-5 w-5 text-primary" aria-hidden="true" />}
                title={careerCms.jobsTitle}
                description={careerCms.jobsDescription}
            />

            <div className="flex flex-wrap gap-1 border-b border-border" role="tablist" aria-label="Opportunity sections">
                <button
                    type="button"
                    role="tab"
                    aria-selected={section === 'opportunities'}
                    onClick={() => setSearchParams({})}
                    className={`forge-press relative min-h-11 px-4 text-sm font-semibold transition-colors -mb-px inline-flex items-center gap-2 ${section === 'opportunities' ? 'text-primary' : 'text-muted-foreground hover:text-foreground'}`}
                >
                    <Briefcase className="h-4 w-4" aria-hidden="true" /> Opportunities
                    {section === 'opportunities' && (
                        <motion.span
                            aria-hidden="true"
                            initial={reduce ? false : { opacity: 0, scaleX: 0.85 }}
                            animate={{ opacity: 1, scaleX: 1 }}
                            transition={{ duration: reduce ? 0 : MOTION_DURATION.micro, ease: MOTION_EASE.out }}
                            className="absolute inset-x-2 bottom-0 h-0.5 origin-center rounded-full bg-primary"
                        />
                    )}
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={section === 'apprenticeships'}
                    onClick={() => setSearchParams({ tab: 'apprenticeships' })}
                    className={`forge-press relative min-h-11 px-4 text-sm font-semibold transition-colors -mb-px inline-flex items-center gap-2 ${section === 'apprenticeships' ? 'text-primary' : 'text-muted-foreground hover:text-foreground'}`}
                >
                    <GraduationCap className="h-4 w-4" aria-hidden="true" /> Apprenticeships
                    {section === 'apprenticeships' && (
                        <motion.span
                            aria-hidden="true"
                            initial={reduce ? false : { opacity: 0, scaleX: 0.85 }}
                            animate={{ opacity: 1, scaleX: 1 }}
                            transition={{ duration: reduce ? 0 : MOTION_DURATION.micro, ease: MOTION_EASE.out }}
                            className="absolute inset-x-2 bottom-0 h-0.5 origin-center rounded-full bg-primary"
                        />
                    )}
                </button>
            </div>

            <AnimatePresence mode="wait" initial={false}>
            {section === 'apprenticeships' ? (
                <motion.div
                    key="apprenticeships"
                    role="tabpanel"
                    initial={reduce ? false : { opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduce ? undefined : { opacity: 0, y: -3 }}
                    transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.out }}
                >
                    <ApprenticeshipOpportunities />
                </motion.div>
            ) : (
            <motion.div
                key="opportunities"
                role="tabpanel"
                initial={reduce ? false : { opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? undefined : { opacity: 0, y: -3 }}
                transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.out }}
                className="space-y-6"
            >
            {/* Sticky Filter Tabs — hugs top edge cleanly when header hides */}
            <div className="forge-sticky-bar forge-sticky-surface overflow-x-auto z-20 py-2.5 border-b border-border/60 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
                <div className="flex gap-1.5 min-w-max">
                    {TABS.map((tab) => (
                        <button
                            key={tab.value}
                            type="button"
                            onClick={() => { setActiveTab(tab.value); setPage(1); }}
                            aria-pressed={activeTab === tab.value}
                            className={`forge-press min-h-11 px-4 rounded-full text-sm font-semibold whitespace-nowrap transition-colors ${activeTab === tab.value ? 'bg-ink text-ink-foreground' : 'text-muted-foreground hover:bg-secondary hover:text-foreground'}`}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>
            </div>

            {/* Content */}
            <div className="min-h-[320px]">
                <AnimatePresence mode="wait" initial={false}>
                {isLoading && page === 1 ? (
                    <motion.div
                        key="jobs-skeleton"
                        initial={reduce ? false : { opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={reduce ? undefined : { opacity: 0 }}
                        transition={{ duration: reduce ? 0 : MOTION_DURATION.micro, ease: MOTION_EASE.out }}
                        className="grid grid-cols-1 md:grid-cols-2 gap-5"
                        aria-busy="true"
                    >
                        {[1, 2, 3, 4].map(i => (
                            <Skeleton key={i} className="h-44 rounded-2xl" />
                        ))}
                    </motion.div>
                ) : isError && jobs.length === 0 ? (
                    <motion.div
                        key="jobs-error"
                        role="alert"
                        initial={reduce ? false : { opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={reduce ? undefined : { opacity: 0 }}
                        transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.out }}
                        className="border-y border-border py-8 flex flex-wrap items-center justify-between gap-4"
                    >
                        <div className="flex items-center gap-3">
                            <AlertCircle className="w-5 h-5 text-error shrink-0" aria-hidden="true" />
                            <p className="text-base text-foreground">Could not load opportunities right now.</p>
                        </div>
                        <button
                            type="button"
                            onClick={() => refetch()}
                            disabled={isFetching}
                            className="forge-press inline-flex min-h-11 items-center rounded-full border border-border px-5 text-sm font-semibold text-foreground hover:bg-secondary disabled:opacity-60"
                        >
                            Try again
                        </button>
                    </motion.div>
                ) : jobs.length === 0 ? (
                    <motion.div
                        key={`jobs-empty-${activeTab}`}
                        initial={reduce ? false : { opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={reduce ? undefined : { opacity: 0 }}
                        transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.out }}
                    >
                        <EmptyState
                            icon={<Briefcase className="w-5 h-5" aria-hidden="true" />}
                            title={`No ${activeTab !== 'ALL' ? TABS.find(t => t.value === activeTab)?.label.toLowerCase() : 'opportunities'} right now`}
                            description="New opportunities are added regularly. Build skills or explore open projects in the meantime."
                            actionLabel={activeTab !== 'ALL' ? 'View all opportunities' : 'Build skills first'}
                            onAction={activeTab !== 'ALL' ? () => setActiveTab('ALL') : undefined}
                            actionTo={activeTab !== 'ALL' ? undefined : '/courses'}
                        />
                    </motion.div>
                ) : (
                    <motion.div
                        key={`jobs-list-${activeTab}`}
                        initial={reduce ? false : { opacity: 0, y: 5 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={reduce ? undefined : { opacity: 0, y: -3 }}
                        transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.out }}
                    >
                    <div className="text-sm text-muted-foreground mb-3 flex items-center justify-between gap-2">
                        <span className="tabular-nums">{total} {total === 1 ? 'opportunity' : 'opportunities'}</span>
                        {Object.values(savedJobs).filter(Boolean).length > 0 && (
                            <span className="inline-flex items-center gap-1 font-semibold text-primary tabular-nums">
                                <Bookmark className="w-3.5 h-3.5" fill="currentColor" aria-hidden="true" />
                                {Object.values(savedJobs).filter(Boolean).length} saved
                            </span>
                        )}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                        {jobs.map((job, idx) => {
                            const daysRemaining = getDaysRemaining(job.deadline);
                            const isClosingSoon = daysRemaining !== null && daysRemaining > 0 && daysRemaining <= 3;
                            const isSaved = !!savedJobs[job.id];

                            return (
                                <motion.article
                                    key={job.id}
                                    initial={reduce ? false : { opacity: 0, y: 6 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={{
                                        duration: reduce ? 0 : MOTION_DURATION.ui,
                                        ease: MOTION_EASE.out,
                                        delay: reduce ? 0 : Math.min(idx % 6, 5) * 0.02,
                                    }}
                                    className="group bg-card border border-border p-5 rounded-2xl hover:border-primary transition-colors flex flex-col h-full min-w-0"
                                >
                                    <div className="flex justify-between items-start mb-3 gap-3">
                                        <div className="flex gap-3 items-start flex-1 min-w-0">
                                            <div className="w-11 h-11 rounded-xl bg-secondary flex items-center justify-center text-foreground font-bold text-lg shrink-0">
                                                {job.company.charAt(0).toUpperCase()}
                                            </div>
                                            <div className="min-w-0">
                                                <h3 className="text-base leading-6 font-semibold text-foreground">
                                                    {job.title}
                                                </h3>
                                                <p className="text-sm text-muted-foreground">
                                                    {job.company}
                                                </p>
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={(e) => toggleSave(job, e)}
                                            aria-label={isSaved ? `Remove ${job.title} from saved` : `Save ${job.title}`}
                                            aria-pressed={isSaved}
                                            className="forge-press min-h-11 min-w-11 -mr-2 -mt-2 inline-flex items-center justify-center text-muted-foreground hover:text-primary transition-colors rounded-full hover:bg-secondary shrink-0"
                                        >
                                            <motion.span
                                                key={isSaved ? 'saved' : 'unsaved'}
                                                initial={reduce ? false : SCALE_IN_PROPS.initial}
                                                animate={{ opacity: 1, scale: 1 }}
                                                transition={{ duration: reduce ? 0 : MOTION_DURATION.micro, ease: MOTION_EASE.out }}
                                                className="inline-flex"
                                            >
                                                <Bookmark className="w-5 h-5" fill={isSaved ? "currentColor" : "none"} aria-hidden="true" />
                                            </motion.span>
                                        </button>
                                    </div>

                                    <div className="flex flex-wrap gap-2 mb-3">
                                        <span className={`text-[13px] font-semibold px-2.5 py-0.5 rounded-full ${getBadgeColor(job.type)}`}>
                                            {formatType(job.type)}
                                        </span>
                                        {job.stipend && (
                                            <span className="text-[13px] font-semibold px-2.5 py-0.5 rounded-full bg-secondary text-foreground">
                                                {job.stipend}
                                            </span>
                                        )}
                                    </div>

                                    {job.tags && job.tags.length > 0 && (
                                        <p className="text-sm text-muted-foreground mb-4">
                                            {job.tags.slice(0, 3).join(' · ')}
                                        </p>
                                    )}

                                    <div className="mt-auto pt-3.5 border-t border-border flex flex-wrap items-center justify-between gap-3">
                                        <div className="text-sm text-muted-foreground">
                                            <span className="inline-flex items-center gap-1.5">
                                                <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> {getTimeAgo(job.posted_at)}
                                            </span>
                                            {daysRemaining !== null && daysRemaining > 0 && (
                                                <span className={`block mt-0.5 tabular-nums ${isClosingSoon ? 'text-error font-semibold' : ''}`}>
                                                    Closes {new Date(job.deadline!).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                                                    {isClosingSoon ? ' (soon)' : ''}
                                                </span>
                                            )}
                                        </div>
                                        <a
                                            href={job.apply_url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="forge-press inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border px-5 text-sm font-semibold text-primary hover:bg-secondary transition-colors shrink-0"
                                        >
                                            Apply <ExternalLink className="w-4 h-4" aria-hidden="true" />
                                        </a>
                                    </div>
                                </motion.article>
                            );
                        })}
                    </div>
                    </motion.div>
                )}
                </AnimatePresence>

                {jobs.length < total && !isLoading && (
                    <div className="mt-8 flex justify-center">
                        <button
                            type="button"
                            onClick={() => setPage(p => p + 1)}
                            className="forge-press inline-flex min-h-11 items-center gap-2 rounded-full border border-border px-6 text-sm font-semibold text-foreground hover:bg-secondary transition-colors"
                        >
                            Load more <ChevronRight className="w-4 h-4" aria-hidden="true" />
                        </button>
                    </div>
                )}
            </div>
            </motion.div>
            )}
            </AnimatePresence>
        </div>
    );
};

export default JobsPage;
