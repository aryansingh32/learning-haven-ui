import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApiQuery, useApiMutation } from '@/hooks/useApi';
import { api } from '@/services/api.svc';
import { Briefcase, Clock, ExternalLink, Bookmark, ChevronRight, GraduationCap, AlertCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Skeleton } from '@/components/ui/skeleton';
import { ApprenticeshipOpportunities } from '@/features/apprenticeship/components/ApprenticeshipOpportunities';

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

    // Tinted with alpha over the themed surface so these stay legible in light and dark mode.
    const getBadgeColor = (type: JobType) => {
        switch (type) {
            case 'JOB': return 'bg-primary/10 text-primary border-primary/20';
            case 'INTERNSHIP': return 'bg-success/10 text-success-text border-success/25';
            case 'HACKATHON': return 'bg-cyan-500/10 text-cyan-800 dark:text-cyan-300 border-cyan-500/25';
            case 'SCHOLARSHIP': return 'bg-reward/10 text-reward-text border-reward/25';
            default: return 'bg-secondary text-muted-foreground border-border';
        }
    };

    const getDaysRemaining = (deadline: string | null) => {
        if (!deadline) return null;
        const days = Math.ceil((new Date(deadline).getTime() - new Date().getTime()) / (1000 * 3600 * 24));
        return days;
    };

    const getTimeAgo = (dateStr: string) => {
        const days = Math.floor((new Date().getTime() - new Date(dateStr).getTime()) / (1000 * 3600 * 24));
        if (days === 0) return 'Posted today';
        if (days === 1) return 'Posted 1 day ago';
        return `Posted ${days} days ago`;
    };

    return (
        <div className="max-w-7xl mx-auto space-y-6 pb-20 md:pb-8">
            {/* Header */}
            <div className="relative overflow-hidden rounded-3xl bg-primary p-6 sm:p-8 md:p-10 shadow-sm text-primary-foreground">
                <div className="relative z-10">
                    <h1 className="font-display text-2xl sm:text-3xl md:text-4xl font-bold mb-2">
                        Opportunities
                    </h1>
                    <p className="text-primary-foreground/90 text-sm md:text-base max-w-xl">
                        Latest jobs, internships, and hackathons — updated daily and curated for you.
                    </p>
                </div>
            </div>

            <div className="flex w-full sm:w-fit max-w-full overflow-x-auto gap-1.5 p-1 rounded-xl bg-secondary/50">
                <button type="button" onClick={() => setSearchParams({})} className={`px-4 py-2 rounded-lg text-sm font-semibold whitespace-nowrap shrink-0 ${section === 'opportunities' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>
                    <Briefcase className="inline h-4 w-4 mr-1.5" /> Opportunities
                </button>
                <button type="button" onClick={() => setSearchParams({ tab: 'apprenticeships' })} className={`px-4 py-2 rounded-lg text-sm font-semibold whitespace-nowrap shrink-0 ${section === 'apprenticeships' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>
                    <GraduationCap className="inline h-4 w-4 mr-1.5" /> Apprenticeships
                </button>
            </div>

            {section === 'apprenticeships' ? <ApprenticeshipOpportunities /> : (
            <>
            {/* Filter Tabs */}
            <div className="overflow-x-auto border-b border-border/50 bg-background sticky top-0 z-20 pt-2">
                <div className="flex gap-5 sm:gap-6 min-w-max">
                    {TABS.map((tab) => (
                        <button
                            key={tab.value}
                            onClick={() => { setActiveTab(tab.value); setPage(1); }}
                            className={`text-sm font-semibold whitespace-nowrap transition-colors relative px-1 pb-3 ${activeTab === tab.value ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
                                }`}
                        >
                            {tab.label}
                            {activeTab === tab.value && (
                                <motion.div
                                    layoutId="activeTabIndicator"
                                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary rounded-full"
                                />
                            )}
                        </button>
                    ))}
                </div>
            </div>

            {/* Content */}
            <div className="min-h-[400px]">
                {isLoading && page === 1 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {[1, 2, 3, 4].map(i => (
                            <Skeleton key={i} className="h-48 rounded-2xl" />
                        ))}
                    </div>
                ) : isError && jobs.length === 0 ? (
                    <div role="alert" className="flex flex-col items-center justify-center p-12 text-center bg-destructive/5 rounded-3xl border border-destructive/30 space-y-3">
                        <AlertCircle className="w-8 h-8 text-destructive" />
                        <h2 className="font-display text-lg font-semibold">Couldn&apos;t load opportunities</h2>
                        <p className="text-muted-foreground text-sm max-w-md">Check your connection and try again.</p>
                        <button
                            type="button"
                            onClick={() => refetch()}
                            disabled={isFetching}
                            className="inline-flex items-center gap-2 border border-border bg-background px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-secondary disabled:opacity-50"
                        >
                            Try again
                        </button>
                    </div>
                ) : jobs.length === 0 ? (
                    <motion.div
                        initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                        className="flex flex-col items-center justify-center p-12 text-center bg-secondary/30 rounded-3xl border border-dashed border-border/60"
                    >
                        <Briefcase className="w-12 h-12 text-muted-foreground/50 mb-4" />
                        <h2 className="font-display text-xl font-semibold mb-2">No {activeTab !== 'ALL' ? TABS.find(t => t.value === activeTab)?.label.toLowerCase() : 'opportunities'} right now</h2>
                        <p className="text-muted-foreground text-body mb-6 max-w-md">New opportunities are added regularly. Meanwhile, explore apprenticeships or set up job alerts.</p>
                        <div className="flex flex-wrap gap-3 justify-center">
                            <button
                                onClick={() => setActiveTab('INTERNSHIP')}
                                className="inline-flex items-center gap-2 bg-primary text-primary-foreground px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-primary"
                            >
                                Browse Internships
                            </button>
                            <Link
                                to="/courses"
                                className="inline-flex items-center gap-2 bg-secondary text-foreground px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-secondary/80"
                            >
                                Build Skills First
                            </Link>
                        </div>
                    </motion.div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6">
                        <AnimatePresence mode="popLayout">
                            {jobs.map((job, idx) => {
                                const daysRemaining = getDaysRemaining(job.deadline);
                                const isClosingSoon = daysRemaining !== null && daysRemaining > 0 && daysRemaining <= 3;

                                return (
                                    <motion.div
                                        key={job.id}
                                        layout
                                        initial={{ opacity: 0, y: 8 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{ delay: Math.min(idx, 6) * 0.03 }}
                                        className="group bg-card hover:bg-card/90 border border-border/50 p-4 sm:p-5 rounded-2xl shadow-sm hover:shadow-md hover:border-primary/40 transition-all flex flex-col h-full min-w-0"
                                    >
                                        <div className="flex justify-between items-start mb-4 gap-3">
                                            <div className="flex gap-3 items-start flex-1 min-w-0">
                                                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary font-bold font-display text-lg sm:text-xl shrink-0">
                                                    {job.company.charAt(0).toUpperCase()}
                                                </div>
                                                <div className="min-w-0">
                                                    <h3 className="text-base sm:text-lg font-bold font-display text-foreground truncate group-hover:text-primary transition-colors">
                                                        {job.title}
                                                    </h3>
                                                    <p className="font-semibold text-muted-foreground text-sm truncate">
                                                        {job.company}
                                                    </p>
                                                </div>
                                            </div>
                                            <button
                                                onClick={(e) => toggleSave(job, e)}
                                                aria-label={savedJobs[job.id] ? `Remove ${job.title} from saved` : `Save ${job.title}`}
                                                aria-pressed={!!savedJobs[job.id]}
                                                className="p-2 -mr-2 -mt-2 text-muted-foreground hover:text-primary transition-colors rounded-full hover:bg-primary/10 shrink-0"
                                            >
                                                <Bookmark className="w-5 h-5" fill={savedJobs[job.id] ? "currentColor" : "none"} />
                                            </button>
                                        </div>

                                        <div className="flex flex-wrap gap-2 mb-4">
                                            <span className={`text-[11px] uppercase tracking-wider font-bold px-2.5 py-0.5 rounded-full border ${getBadgeColor(job.type)}`}>
                                                {job.type}
                                            </span>
                                            {job.stipend && (
                                                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-secondary text-secondary-foreground flex items-center gap-1">
                                                    <Briefcase className="w-3 h-3 shrink-0" /> {job.stipend}
                                                </span>
                                            )}
                                        </div>

                                        {job.tags && job.tags.length > 0 && (
                                            <div className="flex flex-wrap gap-1.5 mb-4">
                                                {job.tags.slice(0, 3).map(tag => (
                                                    <span key={tag} className="text-[11px] bg-secondary text-secondary-foreground px-2 py-0.5 rounded-full">
                                                        #{tag}
                                                    </span>
                                                ))}
                                            </div>
                                        )}

                                        <div className="mt-auto pt-4 border-t border-border/40 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
                                            <div className="flex flex-col min-w-0">
                                                <span className="text-[11px] text-muted-foreground flex items-center gap-1 mb-0.5">
                                                    <Clock className="w-3 h-3 shrink-0" /> {getTimeAgo(job.posted_at)}
                                                </span>
                                                {daysRemaining !== null && daysRemaining > 0 && (
                                                    <span className={`text-[11px] font-medium flex items-center gap-1 ${isClosingSoon ? 'text-destructive font-bold' : 'text-muted-foreground'}`}>
                                                        Deadline: {new Date(job.deadline!).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                                                        {isClosingSoon && ' (Closing soon!)'}
                                                    </span>
                                                )}
                                            </div>
                                            <a
                                                href={job.apply_url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="bg-background hover:bg-primary/10 border border-primary/30 text-primary font-semibold px-4 py-2 flex items-center gap-1.5 rounded-xl text-xs transition-colors uppercase tracking-wider h-max shrink-0 ml-auto"
                                            >
                                                Apply <ExternalLink className="w-3.5 h-3.5" />
                                            </a>
                                        </div>
                                    </motion.div>
                                );
                            })}
                        </AnimatePresence>
                    </div>
                )}

                {/* Load More */}
                {jobs.length < total && !isLoading && (
                    <div className="mt-8 flex justify-center">
                        <button
                            onClick={() => setPage(p => p + 1)}
                            className="bg-secondary/50 hover:bg-secondary text-foreground font-semibold px-6 py-2.5 rounded-full transition-colors flex items-center gap-2 text-sm"
                        >
                            Load More <ChevronRight className="w-4 h-4" />
                        </button>
                    </div>
                )}
            </div>
            </>
            )}
        </div>
    );
};

export default JobsPage;
