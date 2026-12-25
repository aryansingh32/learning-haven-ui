import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { problemsService } from '../services/problems.service';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Badge } from '@/components/ui/badge';
import { MoreHorizontal, Search, Loader2, Plus } from 'lucide-react';
import { useDebounce } from '@/hooks/useDebounce';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { PromptDialog, useConfirm } from '@/components/ConfirmDialog';

const Problems = () => {
    const [page, setPage] = useState(1);
    const [search, setSearch] = useState('');
    const [importOpen, setImportOpen] = useState(false);
    const debouncedSearch = useDebounce(search, 500);
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    const { confirm, dialog: confirmDialog } = useConfirm();

    const { data, isLoading } = useQuery({
        queryKey: ['problems', page, debouncedSearch],
        queryFn: () => problemsService.listProblems(page, 10, debouncedSearch),
    });

    const deleteMutation = useMutation({
        mutationFn: (id: string) => problemsService.deleteProblem(id),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['problems'] });
        },
    });

    const importMutation = useMutation({
        mutationFn: (url: string) => problemsService.importProblems(url),
        onSuccess: (data) => {
            queryClient.invalidateQueries({ queryKey: ['problems'] });
            setImportOpen(false);
            toast.success(`Import complete — imported: ${data.imported}, skipped: ${data.skipped}`);
        },
        onError: (err: any) => {
            toast.error(`Import failed: ${err.response?.data?.error || err.message}`);
        }
    });

    const handleSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
        setSearch(e.target.value);
        setPage(1);
    };

    const handleBulkImport = () => {
        setImportOpen(true);
    };

    const getDifficultyColor = (difficulty: string) => {
        switch (difficulty) {
            case 'Easy': return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
            case 'Medium': return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
            case 'Hard': return 'bg-destructive/15 text-red-300 border-destructive/30';
            default: return 'bg-muted text-muted-foreground border-border';
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h2 className="text-3xl font-bold tracking-tight">Problems</h2>
                    <p className="text-muted-foreground">Manage coding problems and challenges.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button variant="outline" onClick={handleBulkImport} disabled={importMutation.isPending}>
                        {importMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Plus className="mr-2 h-4 w-4" />}
                        Bulk Import
                    </Button>
                    <Button onClick={() => navigate('/problems/new')}>
                        <Plus className="mr-2 h-4 w-4" />
                        New Problem
                    </Button>
                </div>
            </div>

            <div className="flex items-center gap-2">
                <div className="relative w-full sm:w-[250px]">
                    <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                        placeholder="Search problems..."
                        value={search}
                        onChange={handleSearch}
                        className="pl-8 w-full"
                    />
                </div>
            </div>

            <div className="border rounded-md">
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Title</TableHead>
                            <TableHead>Difficulty</TableHead>
                            <TableHead>Category</TableHead>
                            <TableHead>Premium</TableHead>
                            <TableHead className="w-[80px]">Actions</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {isLoading ? (
                            <TableRow>
                                <TableCell colSpan={5} className="h-24 text-center">
                                    <div className="flex justify-center">
                                        <Loader2 className="h-6 w-6 animate-spin" />
                                    </div>
                                </TableCell>
                            </TableRow>
                        ) : data?.problems.length === 0 ? (
                            <TableRow>
                                <TableCell colSpan={5} className="h-24 text-center">
                                    No problems found.
                                </TableCell>
                            </TableRow>
                        ) : (
                            data?.problems.map((problem) => (
                                <TableRow key={problem.id}>
                                    <TableCell>
                                        <div className="font-medium">{problem.title}</div>
                                        <div className="text-xs text-muted-foreground">/{problem.slug}</div>
                                    </TableCell>
                                    <TableCell>
                                        <Badge className={getDifficultyColor(problem.difficulty)} variant="outline">
                                            {problem.difficulty}
                                        </Badge>
                                    </TableCell>
                                    <TableCell>{/* Need category name, but API listing might not have it populated or it's an ID */}
                                        {problem.category_id}
                                    </TableCell>
                                    <TableCell>
                                        {problem.is_premium ? (
                                            <Badge variant="outline" className="bg-amber-500/15 text-amber-300 border-amber-500/30">Premium</Badge>
                                        ) : (
                                            <Badge variant="outline">Free</Badge>
                                        )}
                                    </TableCell>
                                    <TableCell>
                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <Button variant="ghost" className="h-8 w-8 p-0">
                                                    <span className="sr-only">Open menu</span>
                                                    <MoreHorizontal className="h-4 w-4" />
                                                </Button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="end">
                                                <DropdownMenuLabel>Actions</DropdownMenuLabel>
                                                <DropdownMenuItem onClick={() => navigate(`/problems/${problem.id}`)}>
                                                    Edit
                                                </DropdownMenuItem>
                                                <DropdownMenuSeparator />
                                                <DropdownMenuItem
                                                    className="text-destructive focus:text-destructive"
                                                    onClick={async () => {
                                                        if (await confirm({
                                                            title: 'Delete problem?',
                                                            description: `Delete "${problem.title}"? This action cannot be undone.`,
                                                            confirmLabel: 'Delete',
                                                            variant: 'destructive',
                                                        })) {
                                                            deleteMutation.mutate(problem.id);
                                                        }
                                                    }}
                                                >
                                                    Delete
                                                </DropdownMenuItem>
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                    </TableCell>
                                </TableRow>
                            ))
                        )}
                    </TableBody>
                </Table>
            </div>

            <div className="flex items-center justify-end space-x-2">
                <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page === 1 || isLoading}
                >
                    Previous
                </Button>
                <div className="text-sm font-medium">Page {page}</div>
                <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage((p) => p + 1)}
                    disabled={!data || data.problems.length < 10 || isLoading}
                >
                    Next
                </Button>
            </div>
            <PromptDialog
                open={importOpen}
                onOpenChange={setImportOpen}
                title="Bulk Import Problems"
                description="Paste a Google Sheets public CSV export URL."
                label="CSV Export URL"
                placeholder="https://docs.google.com/spreadsheets/d/..."
                inputType="url"
                confirmLabel="Import"
                loading={importMutation.isPending}
                onSubmit={(url) => importMutation.mutate(url)}
            />
            {confirmDialog}
        </div>
    );
};

export default Problems;
