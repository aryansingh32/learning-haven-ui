import React, { useState, useEffect, useRef, useCallback } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useAuth } from '@/context/AuthContext';
import { useApiMutation, useApiQuery } from '@/hooks/useApi';
import { api } from '@/services/api.svc';
import { PageHeader } from '@/components/shared';
import { usePageCms } from '@/hooks/usePageCms';
import { readDraft, removeDraft, writeDraft } from '@/lib/userStorage';
import { MOTION_DURATION, MOTION_EASE, SCALE_IN_PROPS } from '@/lib/motion';
import { FileText, Download, CheckCircle2, ChevronDown, Plus, Trash2, Wand2, LayoutTemplate, Loader2, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';

import { ResumeData, defaultResumeData } from '../types/resume';
import { StandardTemplate } from '../components/resume/StandardTemplate';
import { ModernTemplate } from '../components/resume/ModernTemplate';
import { ClassicTemplate } from '../components/resume/ClassicTemplate';

const SECTIONS = [
    { id: 'personal', title: '1. Personal Information' },
    { id: 'experience', title: '2. Experience' },
    { id: 'projects', title: '3. Projects' },
    { id: 'education', title: '4. Education & Skills' },
    { id: 'extra', title: '5. Extras (Certs, Languages)' },
];

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

// Before drafts were per account they all lived under this one key.
const LEGACY_DRAFT_KEY = 'dsa_os_resume_v2';
const DRAFT_KEY = 'forge_resume';
const UNSYNCED_KEY = 'forge_resume_unsynced';

/** This account's browser draft, adopting the old shared one only if it carries the same email. */
function readResumeDraft(email?: string): ResumeData | null {
    try {
        const own = readDraft(DRAFT_KEY);
        if (own) return JSON.parse(own);
        const legacy = localStorage.getItem(LEGACY_DRAFT_KEY);
        if (!legacy || !email) return null;
        const parsed = JSON.parse(legacy);
        if (String(parsed?.personalInfo?.email ?? '').toLowerCase() !== email.toLowerCase()) return null;
        writeDraft(DRAFT_KEY, legacy);
        writeDraft(UNSYNCED_KEY, '1');
        localStorage.removeItem(LEGACY_DRAFT_KEY);
        return parsed;
    } catch {
        return null;
    }
}

export default function ResumePage() {
    const { user } = useAuth() as any;
    // A different account gets a fresh editor, never the previous one's state.
    return <ResumeEditor key={user?.id ?? 'anonymous'} />;
}

function ResumeEditor() {
    const { user } = useAuth() as any;
    const isPro = user?.role === 'pro' || user?.role === 'standard';
    const reduce = useReducedMotion();
    const { content: careerCms } = usePageCms('careers_and_community', {
        resumeTitle: 'Resume builder',
    });

    const [data, setData] = useState<ResumeData>(defaultResumeData);
    const [activeSection, setActiveSection] = useState('personal');
    const [atsScore, setAtsScore] = useState(0);
    const [selectedTemplate, setSelectedTemplate] = useState<'standard' | 'modern' | 'classic'>('modern');
    const [isPrinting, setIsPrinting] = useState(false);
    const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
    // Track whether we've finished loading from server (or confirmed no data exists)
    const [hasLoadedInitialData, setHasLoadedInitialData] = useState(false);

    // Saved resume: GET /api/user-resume → { resume, version } (this page used to call
    // /api/resume, which doesn't exist, so nothing was ever loaded or saved).
    const { data: apiResumeResponse, isSuccess, isError, refetch } = useApiQuery<any>(['resume', user?.id], '/user-resume', { retry: 1 });
    const apiResumeData = (apiResumeResponse as any)?.data?.resume ?? (apiResumeResponse as any)?.resume ?? null;
    // Only a successful load unlocks autosave: after a failure we don't know what
    // the server holds, and saving would overwrite it.
    const apiLoaded = isSuccess;

    const saveMutation = useApiMutation<any, any>(
        (variables) => api.post('/user-resume', { data: variables })
    );

    // BH-2.4: Single, ordered data-loading effect.
    // Priority: unsynced browser edits > API > browser draft > user profile defaults.
    // Only runs once after the API query succeeds (with or without a saved resume).
    useEffect(() => {
        if (!apiLoaded) return; // wait for query to settle

        const local = readResumeDraft(user?.email);
        const unsynced = Boolean(local && readDraft(UNSYNCED_KEY));
        const source = unsynced ? local : apiResumeData;

        if (source && Object.keys(source).length > 0) {
            // Merge onto defaults so partial payloads never crash
            const normalized: ResumeData = {
                ...defaultResumeData,
                ...source,
                personalInfo: {
                    ...defaultResumeData.personalInfo,
                    ...(source.personalInfo || {}),
                },
                experience: Array.isArray(source.experience) ? source.experience : defaultResumeData.experience,
                projects: Array.isArray(source.projects) ? source.projects : defaultResumeData.projects,
                education: Array.isArray(source.education) ? source.education : defaultResumeData.education,
                certificates: Array.isArray(source.certificates) ? source.certificates : defaultResumeData.certificates,
                languages: Array.isArray(source.languages) ? source.languages : defaultResumeData.languages,
                skills: Array.isArray(source.skills) ? source.skills : defaultResumeData.skills,
            };
            setData(normalized);
        } else if (local) {
            // No server resume yet: the autosave below uploads this draft.
            setData(local);
        } else if (user) {
            // Neither source has data — pre-fill from profile
            setData(prev => ({
                ...prev,
                personalInfo: { ...prev.personalInfo, fullName: user.full_name || '', email: user.email || '' }
            }));
        }
        setHasLoadedInitialData(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [apiLoaded]);

    const lastSeenRef = useRef<string | null>(null);

    // Debounce ref for save
    const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // BH-2.4: Calculate completeness score and debounce-persist on every data change.
    // Only runs after initial data has been loaded to avoid overwriting with defaults.
    useEffect(() => {
        if (!hasLoadedInitialData) return;

        let score = 0;
        const { personalInfo, education, experience, projects, skills } = data;

        if (personalInfo.fullName) score += 4;
        if (personalInfo.email) score += 4;
        if (personalInfo.phone) score += 4;
        if (personalInfo.linkedin) score += 4;
        if (personalInfo.github) score += 4;

        if (education.length > 0) score += 15;
        if (experience.length > 0) score += 20;
        if (projects.length > 0) score += 15;

        if (skills.languages || skills.frameworks) score += 15;

        if (data.certificates.length > 0) score += 5;
        if (data.languages.length > 0) score += 5;
        if (data.references.length > 0) score += 5;

        setAtsScore(Math.min(100, score));
        const serialized = JSON.stringify(data);
        const persistDraft = (unsynced: boolean) => {
            try {
                writeDraft(DRAFT_KEY, serialized);
                if (unsynced) writeDraft(UNSYNCED_KEY, '1');
                else removeDraft(UNSYNCED_KEY);
            } catch {
                /* storage full or blocked: the server save still runs */
            }
        };
        // The first pass after loading is not an edit.
        const edited = lastSeenRef.current !== null && lastSeenRef.current !== serialized;
        lastSeenRef.current = serialized;
        persistDraft(edited || Boolean(readDraft(UNSYNCED_KEY)));

        // Debounced API save — waits 1.5s after last change before persisting
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        setSaveStatus('saving');
        saveTimerRef.current = setTimeout(async () => {
            try {
                await saveMutation.mutateAsync(data);
                if (lastSeenRef.current === serialized) persistDraft(false);
                setSaveStatus('saved');
                // Reset to idle after 3s
                setTimeout(() => setSaveStatus('idle'), 3000);
            } catch (err: any) {
                // Silently swallow 404 — the backend endpoint may not be available yet.
                // Any other error surfaces as a toast.
                const is404 = err?.message?.includes('404') ||
                    err?.response?.status === 404 ||
                    String(err?.message).toLowerCase().includes('not found');
                if (is404) {
                    setSaveStatus('idle');
                    return;
                }
                setSaveStatus('error');
                toast.error(err?.response?.data?.error || 'Failed to save resume. Check your connection.');
            }
        }, 1500);
    }, [data, hasLoadedInitialData]);

    const improveContentMutation = useApiMutation<{ improvedText: string }, { text: string; context: string }>(
        (variables) => api.post('/resume/improve', variables)
    );

    const handleImproveText = async (text: string, context: string, onSuccess: (improved: string) => void) => {
        if (!isPro) {
            toast.error("AI Text Improvement requires Standard or Pro plan.");
            return;
        }
        if (!text || text.length < 10) {
            toast.error("Please write a few words first.");
            return;
        }

        const toastId = toast.loading("AI is enhancing your description...");
        try {
            const res = await improveContentMutation.mutateAsync({ text, context });
            onSuccess(res.improvedText);
            toast.success("Description enhanced!", { id: toastId });
        } catch (error: any) {
            toast.error(error.response?.data?.error || "Failed to improve text", { id: toastId });
        }
    };

    const handleAutoFill = async () => {
        const toastId = toast.loading("Fetching profile data...");
        try {
            const [statsRes, enrollmentsRes] = await Promise.all([
                api.get('/users/me/stats'),
                api.get('/v1/build/enrollments').catch(() => ({ data: { enrollments: [] } }))
            ]);
            
            const rawEnrollments =
                (enrollmentsRes as any)?.data?.enrollments ??
                (enrollmentsRes as any)?.enrollments ??
                (enrollmentsRes as any)?.data?.data?.enrollments ??
                enrollmentsRes;
            const enrollments = Array.isArray(rawEnrollments) ? rawEnrollments : [];
            
            const newProjects = enrollments.map((env: any) => ({
                id: Date.now().toString() + Math.random(),
                title: env.apprenticeship_programs?.title || 'Project',
                techStack: env.language || '',
                link: '',
                duration: '',
                description: `• Completed stage ${env.current_stage || 1} of ${env.apprenticeship_programs?.total_projects || 10}`
            }));

            setData(prev => ({
                ...prev,
                personalInfo: {
                    ...prev.personalInfo,
                    fullName: prev.personalInfo.fullName || user?.full_name || '',
                    email: prev.personalInfo.email || user?.email || '',
                },
                projects: [...prev.projects, ...newProjects]
            }));
            
            toast.success("Profile data imported!", { id: toastId });
        } catch (err) {
            console.error(err);
            toast.error("Failed to auto-fill data.", { id: toastId });
        }
    };

    const addArrayItem = (key: keyof ResumeData, newItem: any) => {
        setData(prev => ({
            ...prev,
            [key]: [...(prev[key] as any[]), { ...newItem, id: Date.now().toString() }]
        }));
    };

    const removeArrayItem = (key: keyof ResumeData, id: string) => {
        setData(prev => ({
            ...prev,
            [key]: (prev[key] as any[]).filter(item => item.id !== id)
        }));
    };

    const updateArrayItem = (key: keyof ResumeData, id: string, field: string, value: string) => {
        setData(prev => ({
            ...prev,
            [key]: (prev[key] as any[]).map(item => item.id === id ? { ...item, [field]: value } : item)
        }));
    };

    const updateNestedField = (parent: keyof ResumeData, field: string, value: string) => {
        setData(prev => ({
            ...prev,
            [parent]: {
                ...(prev[parent] as any),
                [field]: value
            }
        }));
    };

    const handleDownloadPDF = () => {
        setIsPrinting(true);
        toast.success("Generating PDF...");
        setTimeout(() => {
            window.onafterprint = () => setIsPrinting(false);
            window.print();
        }, 500);
    };

    if (isError && !hasLoadedInitialData) {
        return (
            <div role="alert" className="mx-auto max-w-md space-y-3 py-20 text-center">
                <h1 className="text-xl font-semibold text-foreground">Your resume could not be loaded</h1>
                <p className="text-sm text-muted-foreground">Nothing has been changed. Check your connection and try again.</p>
                <button
                    type="button"
                    onClick={() => void refetch()}
                    className="inline-flex min-h-11 items-center rounded-full bg-ink px-6 text-sm font-semibold text-ink-foreground"
                >
                    Retry
                </button>
            </div>
        );
    }

    return (
        <div className="max-w-[1400px] mx-auto space-y-6 pb-20 min-w-0">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 print:hidden">
                <PageHeader
                    tone="career"
                    icon={<FileText className="h-5 w-5 text-primary" aria-hidden="true" />}
                    title={careerCms.resumeTitle}
                    description="Fill your sections, preview live, and export an ATS-ready PDF."
                />
                <div className="flex flex-wrap gap-3 items-center shrink-0">
                    <div className="flex flex-col mr-auto sm:mr-2">
                        <span className="text-sm font-semibold text-muted-foreground mb-1">Completeness</span>
                        <div className="flex items-center gap-2.5">
                            <div className="w-28 h-2 bg-secondary rounded-full overflow-hidden">
                                <div
                                    className={`forge-bar-fill h-full w-full ${atsScore > 75 ? 'bg-success' : atsScore > 50 ? 'bg-learn' : 'bg-primary'}`}
                                    style={{ '--bar-scale': Math.max(0, Math.min(100, atsScore)) / 100 } as React.CSSProperties}
                                />
                            </div>
                            <span className="text-sm font-semibold text-foreground tabular-nums">{atsScore}/100</span>
                        </div>
                        <span className="text-[13px] text-muted-foreground mt-0.5">
                            {atsScore >= 80
                              ? 'Ready to export and share.'
                              : atsScore >= 40
                                ? 'Add projects, skills, and experience to complete it.'
                                : 'Draft started. Add education, projects, and skills.'}
                        </span>
                    </div>
                    <AnimatePresence mode="wait" initial={false}>
                        {saveStatus !== 'idle' && (
                            <motion.div
                                key={saveStatus}
                                role="status"
                                initial={reduce ? false : SCALE_IN_PROPS.initial}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={reduce ? undefined : SCALE_IN_PROPS.exit}
                                transition={{ duration: reduce ? 0 : MOTION_DURATION.micro, ease: MOTION_EASE.out }}
                                className={`inline-flex items-center gap-1.5 text-[13px] font-semibold px-3 py-1 rounded-full shrink-0 ${
                                    saveStatus === 'saving' ? 'bg-secondary text-muted-foreground' :
                                    saveStatus === 'saved' ? 'bg-success/15 text-success-text' :
                                    'bg-error/15 text-error'
                                }`}
                            >
                                {saveStatus === 'saving' && <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                                {saveStatus === 'saved' && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                                {saveStatus === 'error' && <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                                {saveStatus === 'saving' ? 'Saving…' : saveStatus === 'saved' ? 'Saved' : 'Save failed'}
                            </motion.div>
                        )}
                    </AnimatePresence>
                    <button
                        type="button"
                        onClick={handleAutoFill}
                        className="forge-press inline-flex min-h-11 items-center gap-1.5 px-4 rounded-full border border-border text-sm font-semibold text-foreground hover:bg-secondary transition-colors shrink-0"
                    >
                        <Wand2 className="h-4 w-4" aria-hidden="true" /> Auto-fill
                    </button>
                    <button
                        type="button"
                        onClick={handleDownloadPDF}
                        disabled={isPrinting}
                        className="forge-press inline-flex min-h-11 items-center gap-1.5 px-6 rounded-full bg-ink text-ink-foreground text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-60 shrink-0"
                    >
                        <Download className="h-4 w-4" aria-hidden="true" /> {isPrinting ? 'Printing…' : 'Export PDF'}
                    </button>
                </div>
            </div>

            {/* Open template tabs (zero glass box) */}
            <div className="flex flex-wrap items-center gap-2 border-b border-border pb-3 print:hidden" role="tablist" aria-label="Resume templates">
                <span className="inline-flex items-center gap-2 pr-3 mr-1 border-r border-border text-sm font-semibold text-muted-foreground">
                    <LayoutTemplate className="w-4 h-4" aria-hidden="true" /> Template
                </span>
                {([
                    { id: 'modern', label: 'Modern' },
                    { id: 'classic', label: 'Classic' },
                    { id: 'standard', label: 'Minimal' },
                ] as const).map((tpl) => (
                    <button
                        key={tpl.id}
                        type="button"
                        role="tab"
                        aria-selected={selectedTemplate === tpl.id}
                        onClick={() => setSelectedTemplate(tpl.id)}
                        className={`forge-press min-h-11 px-4 rounded-full text-sm font-semibold transition-colors ${selectedTemplate === tpl.id ? 'bg-ink text-ink-foreground' : 'text-muted-foreground hover:bg-secondary hover:text-foreground'}`}
                    >
                        {tpl.label}
                    </button>
                ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 relative items-start">
                {/* Left Side: Open hairline accordion sections (zero nested cards!) */}
                <div className="lg:col-span-5 min-w-0 divide-y divide-border border-y border-border print:hidden">
                    {/* 1. Personal Info Section */}
                    <div>
                        <button
                            type="button"
                            onClick={() => setActiveSection('personal')}
                            aria-expanded={activeSection === 'personal'}
                            className={`w-full min-h-14 py-3 flex items-center justify-between text-base font-semibold text-left transition-colors ${activeSection === 'personal' ? 'text-primary' : 'text-foreground hover:text-primary'}`}
                        >
                            <span>Personal information</span>
                            <ChevronDown className={`h-5 w-5 transition-transform duration-[180ms] ease-[cubic-bezier(0.645,0.045,0.355,1)] motion-reduce:transition-none ${activeSection === 'personal' ? 'rotate-180' : ''}`} aria-hidden="true" />
                        </button>
                        <AnimatePresence initial={false}>
                        {activeSection === 'personal' && (
                            <motion.div
                                key="personal-body"
                                initial={reduce ? false : { opacity: 0, y: -4 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={reduce ? undefined : { opacity: 0, y: -4 }}
                                transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.out }}
                                className="pb-6 pt-1 space-y-4"
                            >
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="sm:col-span-2">
                                        <label htmlFor="res-name" className="text-sm font-semibold text-foreground mb-1 block">Full name</label>
                                        <input id="res-name" type="text" value={data.personalInfo.fullName} onChange={e => updateNestedField('personalInfo', 'fullName', e.target.value)} className="w-full min-h-11 px-3 py-2 rounded-lg bg-card border border-input focus:ring-2 focus:ring-ring outline-none text-sm" placeholder="Your full name" />
                                    </div>
                                    <div className="sm:col-span-2">
                                        <label htmlFor="res-role" className="text-sm font-semibold text-foreground mb-1 block">Target role</label>
                                        <input id="res-role" type="text" value={data.personalInfo.role} onChange={e => updateNestedField('personalInfo', 'role', e.target.value)} className="w-full min-h-11 px-3 py-2 rounded-lg bg-card border border-input focus:ring-2 focus:ring-ring outline-none text-sm" placeholder="Software Engineer" />
                                    </div>
                                    <div className="sm:col-span-2">
                                        <label htmlFor="res-summary" className="text-sm font-semibold text-foreground mb-1 block">Summary</label>
                                        <textarea id="res-summary" value={data.personalInfo.summary} onChange={e => updateNestedField('personalInfo', 'summary', e.target.value)} className="w-full px-3 py-2 rounded-lg bg-card border border-input focus:ring-2 focus:ring-ring outline-none text-sm min-h-[88px]" placeholder="Brief summary of your skills, projects, and goals" />
                                    </div>
                                    <div className="sm:col-span-2">
                                        <label htmlFor="res-avatar" className="text-sm font-semibold text-foreground mb-1 block">Photo URL (optional)</label>
                                        <input id="res-avatar" type="text" value={data.personalInfo.avatarUrl || ''} onChange={e => updateNestedField('personalInfo', 'avatarUrl', e.target.value)} className="w-full min-h-11 px-3 py-2 rounded-lg bg-card border border-input focus:ring-2 focus:ring-ring outline-none text-sm" placeholder="https://..." />
                                    </div>
                                    <div>
                                        <label htmlFor="res-email" className="text-sm font-semibold text-foreground mb-1 block">Email</label>
                                        <input id="res-email" type="email" value={data.personalInfo.email} onChange={e => updateNestedField('personalInfo', 'email', e.target.value)} className="w-full min-h-11 px-3 py-2 rounded-lg bg-card border border-input focus:ring-2 focus:ring-ring outline-none text-sm" placeholder="you@example.com" />
                                    </div>
                                    <div>
                                        <label htmlFor="res-phone" className="text-sm font-semibold text-foreground mb-1 block">Phone</label>
                                        <input id="res-phone" type="tel" value={data.personalInfo.phone} onChange={e => updateNestedField('personalInfo', 'phone', e.target.value)} className="w-full min-h-11 px-3 py-2 rounded-lg bg-card border border-input focus:ring-2 focus:ring-ring outline-none text-sm" placeholder="+91 98765 43210" />
                                    </div>
                                    <div>
                                        <label htmlFor="res-loc" className="text-sm font-semibold text-foreground mb-1 block">Location</label>
                                        <input id="res-loc" type="text" value={data.personalInfo.location} onChange={e => updateNestedField('personalInfo', 'location', e.target.value)} className="w-full min-h-11 px-3 py-2 rounded-lg bg-card border border-input focus:ring-2 focus:ring-ring outline-none text-sm" placeholder="Bengaluru, India" />
                                    </div>
                                    <div>
                                        <label htmlFor="res-li" className="text-sm font-semibold text-foreground mb-1 block">LinkedIn</label>
                                        <input id="res-li" type="text" value={data.personalInfo.linkedin} onChange={e => updateNestedField('personalInfo', 'linkedin', e.target.value)} className="w-full min-h-11 px-3 py-2 rounded-lg bg-card border border-input focus:ring-2 focus:ring-ring outline-none text-sm" placeholder="linkedin.com/in/name" />
                                    </div>
                                    <div>
                                        <label htmlFor="res-gh" className="text-sm font-semibold text-foreground mb-1 block">GitHub</label>
                                        <input id="res-gh" type="text" value={data.personalInfo.github} onChange={e => updateNestedField('personalInfo', 'github', e.target.value)} className="w-full min-h-11 px-3 py-2 rounded-lg bg-card border border-input focus:ring-2 focus:ring-ring outline-none text-sm" placeholder="github.com/username" />
                                    </div>
                                    <div>
                                        <label htmlFor="res-web" className="text-sm font-semibold text-foreground mb-1 block">Portfolio</label>
                                        <input id="res-web" type="text" value={data.personalInfo.portfolio} onChange={e => updateNestedField('personalInfo', 'portfolio', e.target.value)} className="w-full min-h-11 px-3 py-2 rounded-lg bg-card border border-input focus:ring-2 focus:ring-ring outline-none text-sm" placeholder="your-site.com" />
                                    </div>
                                </div>
                            </motion.div>
                        )}
                        </AnimatePresence>
                    </div>

                    {/* 2. Experience Section */}
                    <div>
                        <button
                            type="button"
                            onClick={() => setActiveSection('experience')}
                            aria-expanded={activeSection === 'experience'}
                            className={`w-full min-h-14 py-3 flex items-center justify-between text-base font-semibold text-left transition-colors ${activeSection === 'experience' ? 'text-primary' : 'text-foreground hover:text-primary'}`}
                        >
                            <span className="flex items-center gap-2">
                                <span>Experience</span>
                                <span className="text-[13px] font-semibold bg-secondary text-muted-foreground px-2 py-0.5 rounded-full tabular-nums">{data.experience.length}</span>
                            </span>
                            <ChevronDown className={`h-5 w-5 transition-transform duration-[180ms] ease-[cubic-bezier(0.645,0.045,0.355,1)] motion-reduce:transition-none ${activeSection === 'experience' ? 'rotate-180' : ''}`} aria-hidden="true" />
                        </button>
                        <AnimatePresence initial={false}>
                        {activeSection === 'experience' && (
                            <motion.div
                                key="experience-body"
                                initial={reduce ? false : { opacity: 0, y: -4 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={reduce ? undefined : { opacity: 0, y: -4 }}
                                transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.out }}
                                className="pb-6 pt-1 space-y-6 divide-y divide-border"
                            >
                                {data.experience.map((exp, idx) => (
                                    <div key={exp.id} className="relative pt-4 first:pt-0 space-y-4">
                                        <button type="button" aria-label={`Remove experience ${idx + 1}`} onClick={() => removeArrayItem('experience', exp.id)} className="absolute top-3 right-0 min-h-11 min-w-11 inline-flex items-center justify-center text-muted-foreground hover:text-error rounded-lg transition-colors"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pr-11">
                                            <div className="sm:col-span-2">
                                                <label htmlFor={`exp-role-${exp.id}`} className="text-sm font-semibold text-foreground mb-1 block">Role</label>
                                                <input id={`exp-role-${exp.id}`} type="text" value={exp.role} onChange={e => updateArrayItem('experience', exp.id, 'role', e.target.value)} className="w-full min-h-11 px-3 py-2 rounded-lg bg-card border border-input text-sm" placeholder="Software Engineering Intern" />
                                            </div>
                                            <div>
                                                <label htmlFor={`exp-co-${exp.id}`} className="text-sm font-semibold text-foreground mb-1 block">Company</label>
                                                <input id={`exp-co-${exp.id}`} type="text" value={exp.company} onChange={e => updateArrayItem('experience', exp.id, 'company', e.target.value)} className="w-full min-h-11 px-3 py-2 rounded-lg bg-card border border-input text-sm" placeholder="Company name" />
                                            </div>
                                            <div>
                                                <label htmlFor={`exp-loc-${exp.id}`} className="text-sm font-semibold text-foreground mb-1 block">Location</label>
                                                <input id={`exp-loc-${exp.id}`} type="text" value={exp.location} onChange={e => updateArrayItem('experience', exp.id, 'location', e.target.value)} className="w-full min-h-11 px-3 py-2 rounded-lg bg-card border border-input text-sm" placeholder="Bengaluru, India" />
                                            </div>
                                            <div className="sm:col-span-2">
                                                <label htmlFor={`exp-dur-${exp.id}`} className="text-sm font-semibold text-foreground mb-1 block">Duration</label>
                                                <input id={`exp-dur-${exp.id}`} type="text" value={exp.duration} onChange={e => updateArrayItem('experience', exp.id, 'duration', e.target.value)} className="w-full min-h-11 px-3 py-2 rounded-lg bg-card border border-input text-sm" placeholder="May 2025 – Jul 2025" />
                                            </div>
                                        </div>
                                        <div>
                                            <label htmlFor={`exp-desc-${exp.id}`} className="text-sm font-semibold text-foreground mb-1 block">Achievements</label>
                                            <textarea
                                                id={`exp-desc-${exp.id}`}
                                                value={exp.description}
                                                onChange={e => updateArrayItem('experience', exp.id, 'description', e.target.value)}
                                                className="w-full px-3 py-2 rounded-lg bg-card border border-input text-sm min-h-[100px] leading-relaxed resize-y"
                                                placeholder="• Built REST APIs with Node.js and PostgreSQL"
                                            />
                                        </div>
                                    </div>
                                ))}
                                <button
                                    type="button"
                                    onClick={() => addArrayItem('experience', { role: '', company: '', location: '', duration: '', description: '' })}
                                    className="forge-press w-full min-h-11 mt-4 border border-dashed border-border hover:border-primary text-sm font-semibold rounded-full text-primary flex items-center justify-center gap-2"
                                >
                                    <Plus className="h-4 w-4" aria-hidden="true" /> Add experience
                                </button>
                            </motion.div>
                        )}
                        </AnimatePresence>
                    </div>

                    {/* 3. Projects Section */}
                    <div>
                        <button
                            type="button"
                            onClick={() => setActiveSection('projects')}
                            aria-expanded={activeSection === 'projects'}
                            className={`w-full min-h-14 py-3 flex items-center justify-between text-base font-semibold text-left transition-colors ${activeSection === 'projects' ? 'text-primary' : 'text-foreground hover:text-primary'}`}
                        >
                            <span className="flex items-center gap-2">
                                <span>Projects</span>
                                <span className="text-[13px] font-semibold bg-secondary text-muted-foreground px-2 py-0.5 rounded-full tabular-nums">{data.projects.length}</span>
                            </span>
                            <ChevronDown className={`h-5 w-5 transition-transform duration-[180ms] ease-[cubic-bezier(0.645,0.045,0.355,1)] motion-reduce:transition-none ${activeSection === 'projects' ? 'rotate-180' : ''}`} aria-hidden="true" />
                        </button>
                        <AnimatePresence initial={false}>
                        {activeSection === 'projects' && (
                            <motion.div
                                key="projects-body"
                                initial={reduce ? false : { opacity: 0, y: -4 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={reduce ? undefined : { opacity: 0, y: -4 }}
                                transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.out }}
                                className="pb-6 pt-1 space-y-6 divide-y divide-border"
                            >
                                {data.projects.map((proj, idx) => (
                                    <div key={proj.id} className="relative pt-4 first:pt-0 space-y-4">
                                        <button type="button" aria-label={`Remove project ${idx + 1}`} onClick={() => removeArrayItem('projects', proj.id)} className="absolute top-3 right-0 min-h-11 min-w-11 inline-flex items-center justify-center text-muted-foreground hover:text-error rounded-lg"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pr-11">
                                            <div className="sm:col-span-2">
                                                <label htmlFor={`proj-title-${proj.id}`} className="text-sm font-semibold text-foreground mb-1 block">Project title</label>
                                                <input id={`proj-title-${proj.id}`} type="text" value={proj.title} onChange={e => updateArrayItem('projects', proj.id, 'title', e.target.value)} className="w-full min-h-11 px-3 py-2 rounded-lg bg-card border border-input text-sm" placeholder="Habit Tracker App" />
                                            </div>
                                            <div>
                                                <label htmlFor={`proj-stack-${proj.id}`} className="text-sm font-semibold text-foreground mb-1 block">Tech stack</label>
                                                <input id={`proj-stack-${proj.id}`} type="text" value={proj.techStack} onChange={e => updateArrayItem('projects', proj.id, 'techStack', e.target.value)} className="w-full min-h-11 px-3 py-2 rounded-lg bg-card border border-input text-sm" placeholder="React, Node.js, MongoDB" />
                                            </div>
                                            <div>
                                                <label htmlFor={`proj-dur-${proj.id}`} className="text-sm font-semibold text-foreground mb-1 block">Year</label>
                                                <input id={`proj-dur-${proj.id}`} type="text" value={proj.duration} onChange={e => updateArrayItem('projects', proj.id, 'duration', e.target.value)} className="w-full min-h-11 px-3 py-2 rounded-lg bg-card border border-input text-sm" placeholder="2025" />
                                            </div>
                                        </div>
                                        <div>
                                            <label htmlFor={`proj-desc-${proj.id}`} className="text-sm font-semibold text-foreground block mb-1">Impact</label>
                                            <textarea
                                                id={`proj-desc-${proj.id}`}
                                                value={proj.description}
                                                onChange={e => updateArrayItem('projects', proj.id, 'description', e.target.value)}
                                                className="w-full px-3 py-2 rounded-lg bg-card border border-input text-sm min-h-[100px] resize-y"
                                                placeholder="• Built stage-checked backend endpoints and tests"
                                            />
                                        </div>
                                    </div>
                                ))}
                                <button
                                    type="button"
                                    onClick={() => addArrayItem('projects', { title: '', techStack: '', link: '', duration: '', description: '' })}
                                    className="forge-press w-full min-h-11 mt-4 border border-dashed border-border hover:border-primary text-sm font-semibold rounded-full text-primary flex items-center justify-center gap-2"
                                >
                                    <Plus className="h-4 w-4" aria-hidden="true" /> Add project
                                </button>
                            </motion.div>
                        )}
                        </AnimatePresence>
                    </div>

                    {/* 4. Education & Skills Section */}
                    <div>
                        <button
                            type="button"
                            onClick={() => setActiveSection('education')}
                            aria-expanded={activeSection === 'education'}
                            className={`w-full min-h-14 py-3 flex items-center justify-between text-base font-semibold text-left transition-colors ${activeSection === 'education' ? 'text-primary' : 'text-foreground hover:text-primary'}`}
                        >
                            <span>Education and skills</span>
                            <ChevronDown className={`h-5 w-5 transition-transform duration-[180ms] ease-[cubic-bezier(0.645,0.045,0.355,1)] motion-reduce:transition-none ${activeSection === 'education' ? 'rotate-180' : ''}`} aria-hidden="true" />
                        </button>
                        <AnimatePresence initial={false}>
                        {activeSection === 'education' && (
                            <motion.div
                                key="education-body"
                                initial={reduce ? false : { opacity: 0, y: -4 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={reduce ? undefined : { opacity: 0, y: -4 }}
                                transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.out }}
                                className="pb-6 pt-1 space-y-6"
                            >
                                <div className="space-y-3">
                                    <p className="text-sm font-semibold text-foreground">Skills (comma separated)</p>
                                    <div>
                                        <label htmlFor="res-lang" className="text-sm text-muted-foreground block mb-1">Languages</label>
                                        <input id="res-lang" type="text" value={data.skills.languages} onChange={e => updateNestedField('skills', 'languages', e.target.value)} className="w-full min-h-11 px-3 py-2 rounded-lg bg-card border border-input text-sm" placeholder="Java, JavaScript, Python" />
                                    </div>
                                    <div>
                                        <label htmlFor="res-fw" className="text-sm text-muted-foreground block mb-1">Frameworks</label>
                                        <input id="res-fw" type="text" value={data.skills.frameworks} onChange={e => updateNestedField('skills', 'frameworks', e.target.value)} className="w-full min-h-11 px-3 py-2 rounded-lg bg-card border border-input text-sm" placeholder="React, Express, Spring Boot" />
                                    </div>
                                    <div>
                                        <label htmlFor="res-tools" className="text-sm text-muted-foreground block mb-1">Tools and databases</label>
                                        <input id="res-tools" type="text" value={data.skills.tools} onChange={e => updateNestedField('skills', 'tools', e.target.value)} className="w-full min-h-11 px-3 py-2 rounded-lg bg-card border border-input text-sm" placeholder="Git, Docker, PostgreSQL, MongoDB" />
                                    </div>
                                    <div>
                                        <label htmlFor="res-soft" className="text-sm text-muted-foreground block mb-1">Soft skills</label>
                                        <input id="res-soft" type="text" value={data.skills.softSkills} onChange={e => updateNestedField('skills', 'softSkills', e.target.value)} className="w-full min-h-11 px-3 py-2 rounded-lg bg-card border border-input text-sm" placeholder="Teamwork, Communication" />
                                    </div>
                                </div>
                                <div className="border-t border-border pt-5 space-y-4">
                                    <p className="text-sm font-semibold text-foreground">Education</p>
                                    {data.education.map((edu, idx) => (
                                        <div key={edu.id} className="relative space-y-3 border-b border-border pb-4 last:border-b-0">
                                            <button type="button" aria-label={`Remove education ${idx + 1}`} onClick={() => removeArrayItem('education', edu.id)} className="absolute top-0 right-0 min-h-11 min-w-11 inline-flex items-center justify-center text-muted-foreground hover:text-error rounded-lg"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pr-11">
                                                <div className="sm:col-span-2">
                                                    <label htmlFor={`edu-inst-${edu.id}`} className="text-sm font-semibold text-foreground mb-1 block">Institution</label>
                                                    <input id={`edu-inst-${edu.id}`} type="text" value={edu.institution} onChange={e => updateArrayItem('education', edu.id, 'institution', e.target.value)} className="w-full min-h-11 px-3 py-2 rounded-lg bg-card border border-input text-sm" placeholder="Your college or university" />
                                                </div>
                                                <div>
                                                    <label htmlFor={`edu-deg-${edu.id}`} className="text-sm font-semibold text-foreground mb-1 block">Degree</label>
                                                    <input id={`edu-deg-${edu.id}`} type="text" value={edu.degree} onChange={e => updateArrayItem('education', edu.id, 'degree', e.target.value)} className="w-full min-h-11 px-3 py-2 rounded-lg bg-card border border-input text-sm" placeholder="B.E. Computer Science" />
                                                </div>
                                                <div>
                                                    <label htmlFor={`edu-yr-${edu.id}`} className="text-sm font-semibold text-foreground mb-1 block">Year</label>
                                                    <input id={`edu-yr-${edu.id}`} type="text" value={edu.year} onChange={e => updateArrayItem('education', edu.id, 'year', e.target.value)} className="w-full min-h-11 px-3 py-2 rounded-lg bg-card border border-input text-sm" placeholder="2022 – 2026" />
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                    <button
                                        type="button"
                                        onClick={() => addArrayItem('education', { institution: '', degree: '', location: '', year: '', gpa: '' })}
                                        className="forge-press w-full min-h-11 border border-dashed border-border hover:border-primary text-sm font-semibold rounded-full text-primary flex items-center justify-center gap-2"
                                    >
                                        <Plus className="h-4 w-4" aria-hidden="true" /> Add education
                                    </button>
                                </div>
                            </motion.div>
                        )}
                        </AnimatePresence>
                    </div>

                    {/* 5. Extras Section */}
                    <div>
                        <button
                            type="button"
                            onClick={() => setActiveSection('extra')}
                            aria-expanded={activeSection === 'extra'}
                            className={`w-full min-h-14 py-3 flex items-center justify-between text-base font-semibold text-left transition-colors ${activeSection === 'extra' ? 'text-primary' : 'text-foreground hover:text-primary'}`}
                        >
                            <span>Certificates, languages, and references</span>
                            <ChevronDown className={`h-5 w-5 transition-transform duration-[180ms] ease-[cubic-bezier(0.645,0.045,0.355,1)] motion-reduce:transition-none ${activeSection === 'extra' ? 'rotate-180' : ''}`} aria-hidden="true" />
                        </button>
                        <AnimatePresence initial={false}>
                        {activeSection === 'extra' && (
                            <motion.div
                                key="extra-body"
                                initial={reduce ? false : { opacity: 0, y: -4 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={reduce ? undefined : { opacity: 0, y: -4 }}
                                transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.out }}
                                className="pb-6 pt-1 space-y-6"
                            >
                                <div className="space-y-3">
                                    <p className="text-sm font-semibold text-foreground">Certificates</p>
                                    {data.certificates.map((cert, idx) => (
                                        <div key={cert.id} className="relative grid grid-cols-1 sm:grid-cols-2 gap-3 pr-11 border-b border-border pb-3">
                                            <button type="button" aria-label={`Remove certificate ${idx + 1}`} onClick={() => removeArrayItem('certificates', cert.id)} className="absolute top-0 right-0 min-h-11 min-w-11 inline-flex items-center justify-center text-muted-foreground hover:text-error"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
                                            <input type="text" aria-label="Certificate title" value={cert.title} onChange={e => updateArrayItem('certificates', cert.id, 'title', e.target.value)} className="sm:col-span-2 w-full min-h-11 px-3 rounded-lg bg-card border border-input text-sm" placeholder="DSA Foundations Certificate" />
                                            <input type="text" aria-label="Issuer" value={cert.issuer} onChange={e => updateArrayItem('certificates', cert.id, 'issuer', e.target.value)} className="w-full min-h-11 px-3 rounded-lg bg-card border border-input text-sm" placeholder="Forge" />
                                            <input type="text" aria-label="Year" value={cert.year} onChange={e => updateArrayItem('certificates', cert.id, 'year', e.target.value)} className="w-full min-h-11 px-3 rounded-lg bg-card border border-input text-sm" placeholder="2026" />
                                        </div>
                                    ))}
                                    <button type="button" onClick={() => addArrayItem('certificates', { title: '', issuer: '', year: '', link: '' })} className="min-h-11 text-sm text-primary font-semibold inline-flex items-center gap-1.5 hover:underline">
                                        <Plus className="w-4 h-4" aria-hidden="true" /> Add certificate
                                    </button>
                                </div>

                                <div className="border-t border-border pt-5 space-y-3">
                                    <p className="text-sm font-semibold text-foreground">Spoken languages</p>
                                    {data.languages.map((lang, idx) => (
                                        <div key={lang.id} className="relative flex flex-col sm:flex-row gap-2 sm:gap-3 pr-11">
                                            <button type="button" aria-label={`Remove language ${idx + 1}`} onClick={() => removeArrayItem('languages', lang.id)} className="absolute top-0 right-0 min-h-11 min-w-11 inline-flex items-center justify-center text-muted-foreground hover:text-error"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
                                            <input type="text" aria-label="Language" value={lang.name} onChange={e => updateArrayItem('languages', lang.id, 'name', e.target.value)} className="flex-1 min-h-11 px-3 rounded-lg bg-card border border-input text-sm" placeholder="English" />
                                            <input type="text" aria-label="Proficiency" value={lang.proficiency} onChange={e => updateArrayItem('languages', lang.id, 'proficiency', e.target.value)} className="flex-1 min-h-11 px-3 rounded-lg bg-card border border-input text-sm" placeholder="Fluent" />
                                        </div>
                                    ))}
                                    <button type="button" onClick={() => addArrayItem('languages', { name: '', proficiency: '' })} className="min-h-11 text-sm text-primary font-semibold inline-flex items-center gap-1.5 hover:underline">
                                        <Plus className="w-4 h-4" aria-hidden="true" /> Add language
                                    </button>
                                </div>

                                <div className="border-t border-border pt-5 space-y-3">
                                    <p className="text-sm font-semibold text-foreground">References</p>
                                    {data.references.map((ref, idx) => (
                                        <div key={ref.id} className="relative grid grid-cols-1 sm:grid-cols-2 gap-3 pr-11 border-b border-border pb-3">
                                            <button type="button" aria-label={`Remove reference ${idx + 1}`} onClick={() => removeArrayItem('references', ref.id)} className="absolute top-0 right-0 min-h-11 min-w-11 inline-flex items-center justify-center text-muted-foreground hover:text-error"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
                                            <input type="text" aria-label="Reference name" value={ref.name} onChange={e => updateArrayItem('references', ref.id, 'name', e.target.value)} className="sm:col-span-2 w-full min-h-11 px-3 rounded-lg bg-card border border-input text-sm" placeholder="Rohan Verma" />
                                            <input type="text" aria-label="Reference role" value={ref.role} onChange={e => updateArrayItem('references', ref.id, 'role', e.target.value)} className="w-full min-h-11 px-3 rounded-lg bg-card border border-input text-sm" placeholder="Senior Engineer" />
                                            <input type="text" aria-label="Reference company" value={ref.company} onChange={e => updateArrayItem('references', ref.id, 'company', e.target.value)} className="w-full min-h-11 px-3 rounded-lg bg-card border border-input text-sm" placeholder="Company name" />
                                            <input type="text" aria-label="Reference contact" value={ref.contact} onChange={e => updateArrayItem('references', ref.id, 'contact', e.target.value)} className="sm:col-span-2 w-full min-h-11 px-3 rounded-lg bg-card border border-input text-sm" placeholder="rohan@example.com" />
                                        </div>
                                    ))}
                                    <button type="button" onClick={() => addArrayItem('references', { name: '', role: '', company: '', contact: '' })} className="min-h-11 text-sm text-primary font-semibold inline-flex items-center gap-1.5 hover:underline">
                                        <Plus className="w-4 h-4" aria-hidden="true" /> Add reference
                                    </button>
                                </div>

                                <div className="border-t border-border pt-5">
                                    <label htmlFor="res-interests" className="text-sm font-semibold text-foreground mb-1.5 block">Interests (comma separated)</label>
                                    <input id="res-interests" type="text" value={data.interests} onChange={e => setData(prev => ({ ...prev, interests: e.target.value }))} className="w-full min-h-11 px-3 rounded-lg bg-card border border-input text-sm" placeholder="Backend systems, Open source" />
                                </div>
                            </motion.div>
                        )}
                        </AnimatePresence>
                    </div>
                </div>

                {/* Right Side: Live Resume Preview (Col Span 7) */}
                <div className="lg:col-span-7 min-w-0 bg-white rounded-md border border-border overflow-x-auto print:col-span-12 print:m-0 print:border-none min-h-[420px] lg:min-h-[1056px] relative">
                    <AnimatePresence mode="wait" initial={false}>
                        <motion.div
                            key={selectedTemplate}
                            initial={reduce ? false : { opacity: 0, y: 4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={reduce ? undefined : { opacity: 0, y: -3 }}
                            transition={{ duration: reduce ? 0 : MOTION_DURATION.ui, ease: MOTION_EASE.out }}
                            className="print:!opacity-100 print:!transform-none"
                        >
                            {selectedTemplate === 'modern' && <ModernTemplate data={data} />}
                            {selectedTemplate === 'classic' && <ClassicTemplate data={data} />}
                            {selectedTemplate === 'standard' && <StandardTemplate data={data} />}
                        </motion.div>
                    </AnimatePresence>
                </div>
            </div>
        </div>
    );
}
