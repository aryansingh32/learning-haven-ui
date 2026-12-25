import { useQuery } from '@tanstack/react-query';
import api from '../services/api';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { AlertCircle, FlaskConical, Play, Square, Settings, Users, BarChart, Plus, Loader2 } from 'lucide-react';

interface Experiment {
    id: number | string;
    name?: string;
    AI_Tutor_Voice?: string;
    key: string;
    status: string;
    traffic: number;
    variants: string[];
    primaryMetric: string;
}

export default function Experiments() {
    const { data: experiments, isLoading, isError, isFetching, refetch } = useQuery({
        queryKey: ['experiments'],
        queryFn: async () => {
            try {
                const res = await api.get('/admin/experiments');
                return res.data.experiments || res.data || [];
            } catch (err: any) {
                if (err.response?.status === 404) {
                    return [];
                }
                throw err;
            }
        }
    });

    return (
        <div className="space-y-6 max-w-6xl">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h2 className="text-3xl font-bold tracking-tight">A/B Testing</h2>
                    <p className="text-muted-foreground mt-1">Monitor live experiments. Authoring controls are coming soon.</p>
                </div>
                <Button disabled title="Coming soon">
                    <Plus className="mr-2 h-4 w-4" /> New Experiment (Coming soon)
                </Button>
            </div>

            {isLoading ? (
                <div className="flex justify-center p-12">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </div>
            ) : isError ? (
                <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-6 text-center space-y-3">
                    <AlertCircle className="h-7 w-7 text-red-300 mx-auto" />
                    <p className="text-sm text-red-200">Could not load experiments.</p>
                    <Button variant="outline" disabled={isFetching} onClick={() => void refetch()}>
                        {isFetching ? 'Retrying…' : 'Retry'}
                    </Button>
                </div>
            ) : !experiments || experiments.length === 0 ? (
                <Card className="border-dashed">
                    <CardContent className="flex flex-col items-center justify-center p-12 text-center text-muted-foreground">
                        <FlaskConical className="h-12 w-12 mb-4 text-muted/50" />
                        <p className="text-lg font-medium">No experiments found</p>
                        <p className="text-sm">You haven't created any A/B tests yet.</p>
                    </CardContent>
                </Card>
            ) : (
                <div className="grid gap-4">
                    {experiments.map((exp: Experiment) => (
                        <Card key={exp.id} className="border-0 shadow-sm hover:shadow-md transition-shadow">
                            <CardContent className="p-5">
                                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                                    <div className="flex-1 space-y-1">
                                        <div className="flex items-center gap-3">
                                            <h3 className="text-lg font-semibold">{exp.name || exp.AI_Tutor_Voice}</h3>
                                            <Badge
                                                variant="outline"
                                                className={
                                                    exp.status === 'running'
                                                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                                        : exp.status === 'paused'
                                                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                                            : 'bg-muted text-muted-foreground border-border'
                                                }
                                            >
                                                {(exp.status || '').toUpperCase()}
                                            </Badge>
                                        </div>
                                        <p className="text-sm font-mono text-muted-foreground">{exp.key}</p>
                                    </div>

                                    <div className="flex items-center gap-8 px-4 md:border-x">
                                        <div className="text-center">
                                            <p className="text-xs text-muted-foreground uppercase tracking-wider font-semibold mb-1">Traffic Split</p>
                                            <div className="flex items-center gap-2">
                                                <Users className="w-4 h-4 text-primary" />
                                                <span className="font-bold tabular-nums">{exp.traffic}%</span>
                                            </div>
                                        </div>
                                        <div className="text-center hidden sm:block">
                                            <p className="text-xs text-muted-foreground uppercase tracking-wider font-semibold mb-1">Primary Metric</p>
                                            <div className="flex items-center gap-2">
                                                <BarChart className="w-4 h-4 text-blue-400" />
                                                <span className="font-semibold text-sm">{exp.primaryMetric}</span>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-3 md:min-w-[170px] justify-end">
                                        {exp.status === 'running' ? (
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                disabled
                                                title="Coming soon"
                                                className="border-amber-500/30 text-amber-300"
                                            >
                                                <Square className="w-3 h-3 mr-2" /> Pause
                                            </Button>
                                        ) : (
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                disabled
                                                title="Coming soon"
                                                className="border-emerald-500/30 text-emerald-300"
                                            >
                                                <Play className="w-3 h-3 mr-2" /> Start
                                            </Button>
                                        )}
                                        <Button variant="ghost" size="icon" disabled title="Coming soon" aria-label="Experiment settings (coming soon)">
                                            <Settings className="w-4 h-4" />
                                        </Button>
                                    </div>
                                </div>

                                {/* Variants Bar */}
                                <div className="mt-5 pt-4 border-t flex flex-wrap gap-4">
                                    {exp.variants?.map((v, i) => (
                                        <div key={i} className="flex items-center gap-2 text-sm bg-accent/50 px-3 py-1.5 rounded-md">
                                            <div className={`w-2 h-2 rounded-full ${i === 0 ? 'bg-slate-400' : i === 1 ? 'bg-blue-400' : 'bg-amber-400'}`} />
                                            {v}
                                        </div>
                                    ))}
                                </div>
                            </CardContent>
                        </Card>
                    ))}
                </div>
            )}
        </div>
    );
}
