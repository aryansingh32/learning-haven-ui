import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Search, Shield, Plus, Lock, Unlock, Loader2, AlertCircle } from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../services/api';
import { toast } from 'sonner';

export default function Permissions() {
    const [search, setSearch] = useState('');
    const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
    const [showCreateRole, setShowCreateRole] = useState(false);
    const [newRole, setNewRole] = useState({ name: '', description: '' });
    const queryClient = useQueryClient();

    const {
        data: roles = [],
        isLoading: isLoadingRoles,
        isError: rolesError,
        isFetching: isFetchingRoles,
        refetch: refetchRoles,
    } = useQuery({
        queryKey: ['admin-roles'],
        queryFn: async () => {
            const { data } = await api.get('/admin/roles');
            return data;
        }
    });

    const {
        data: permissions = [],
        isLoading: isLoadingPermissions,
        isError: permissionsError,
        isFetching: isFetchingPermissions,
        refetch: refetchPermissions,
    } = useQuery({
        queryKey: ['admin-permissions', selectedRoleId],
        queryFn: async () => {
            const { data } = await api.get(`/admin/roles/${selectedRoleId}/permissions`);
            return data;
        },
        enabled: !!selectedRoleId
    });

    // Handle local changes to permissions
    const [editedPermissions, setEditedPermissions] = useState<any[]>([]);

    // When permissions change from API or role changes, reset edited state
    useEffect(() => {
        setEditedPermissions(Array.isArray(permissions) ? permissions : []);
    }, [permissions, selectedRoleId]);

    const handleCheckboxChange = (resource: string, field: string, checked: boolean) => {
        setEditedPermissions(prev => {
            const base = prev.length > 0 ? prev : (Array.isArray(permissions) ? permissions : []);
            const updated = [...base];
            const idx = updated.findIndex(p => p.resource === resource);
            if (idx >= 0) {
                updated[idx] = { ...updated[idx], [field]: checked };
            } else {
                updated.push({
                    resource,
                    can_view: false,
                    can_create: false,
                    can_edit: false,
                    can_delete: false,
                    [field]: checked
                });
            }
            return updated;
        });
    };

    const updateMutation = useMutation({
        mutationFn: async () => {
            await api.put(`/admin/roles/${selectedRoleId}/permissions`, { permissions: editedPermissions });
        },
        onSuccess: () => {
            toast.success('Permissions updated successfully');
            queryClient.invalidateQueries({ queryKey: ['admin-permissions', selectedRoleId] });
        },
        onError: () => {
            toast.error('Failed to update permissions');
        }
    });

    const createRoleMutation = useMutation({
        mutationFn: async () => {
            await api.post('/admin/roles', newRole);
        },
        onSuccess: () => {
            toast.success('Role created successfully');
            queryClient.invalidateQueries({ queryKey: ['admin-roles'] });
            setShowCreateRole(false);
            setNewRole({ name: '', description: '' });
        },
        onError: () => {
            toast.error('Failed to create role');
        }
    });

    const selectedRole = roles.find((r: any) => r.id === selectedRoleId);
    const displayPermissions = editedPermissions.length > 0 ? editedPermissions : (Array.isArray(permissions) ? permissions : []);

    const getPerm = (resource: string, field: string) => {
        const p = displayPermissions.find((item: any) => item.resource === resource);
        return p ? Boolean(p[field]) : false;
    };

    return (
        <div className="space-y-6 max-w-6xl">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h2 className="text-3xl font-bold tracking-tight">Role & Permissions</h2>
                    <p className="text-muted-foreground mt-1">Manage role-based access overrides across the platform.</p>
                </div>
                <Button onClick={() => setShowCreateRole(true)}>
                    <Plus className="w-4 h-4 mr-2" /> Create Role
                </Button>
            </div>

            {showCreateRole && (
                <Card className="border-0 shadow-md mb-6">
                    <CardHeader>
                        <CardTitle className="text-base">Create New Role</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div>
                            <label htmlFor="new-role-name" className="text-sm font-medium mb-1 block">Role Name</label>
                            <Input id="new-role-name" value={newRole.name} onChange={e => setNewRole({...newRole, name: e.target.value})} placeholder="e.g. Moderator" />
                        </div>
                        <div>
                            <label htmlFor="new-role-desc" className="text-sm font-medium mb-1 block">Description</label>
                            <Input id="new-role-desc" value={newRole.description} onChange={e => setNewRole({...newRole, description: e.target.value})} placeholder="e.g. Can moderate content" />
                        </div>
                        <div className="flex gap-2 justify-end">
                            <Button variant="outline" onClick={() => setShowCreateRole(false)}>Cancel</Button>
                            <Button onClick={() => createRoleMutation.mutate()} disabled={createRoleMutation.isPending || !newRole.name.trim()}>
                                {createRoleMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                                Create
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="md:col-span-1 space-y-4">
                    <Card className="border-0 shadow-md h-full">
                        <CardHeader>
                            <CardTitle className="text-base flex items-center gap-2">
                                <Shield className="w-4 h-4 text-primary" /> Roles
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-2 px-3">
                            <div className="px-1 mb-4">
                                <div className="relative">
                                    <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                                    <Input 
                                        placeholder="Search roles..." 
                                        className="pl-8" 
                                        value={search}
                                        onChange={(e) => setSearch(e.target.value)}
                                    />
                                </div>
                            </div>
                            
                            {isLoadingRoles ? (
                                <div className="flex justify-center p-4"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
                            ) : rolesError ? (
                                <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-4 text-center space-y-2">
                                    <AlertCircle className="w-5 h-5 text-red-300 mx-auto" />
                                    <p className="text-sm text-red-200">Could not load roles.</p>
                                    <Button size="sm" variant="outline" disabled={isFetchingRoles} onClick={() => void refetchRoles()}>
                                        {isFetchingRoles ? 'Retrying...' : 'Retry'}
                                    </Button>
                                </div>
                            ) : roles.length === 0 ? (
                                <p className="text-sm text-muted-foreground text-center py-4">No roles found.</p>
                            ) : (
                                roles
                                    .filter((r: any) => r.name.toLowerCase().includes(search.toLowerCase()))
                                    .map((role: any) => (
                                    <button
                                        key={role.id}
                                        type="button"
                                        onClick={() => {
                                            setSelectedRoleId(role.id);
                                            setEditedPermissions([]);
                                        }}
                                        aria-pressed={selectedRoleId === role.id}
                                        className={`w-full text-left p-3 rounded-lg hover:bg-accent cursor-pointer transition-colors border ${selectedRoleId === role.id ? 'border-primary bg-accent/50' : 'border-transparent hover:border-border'}`}
                                    >
                                        <div className="flex items-center justify-between">
                                            <p className="font-semibold text-sm">{role.name}</p>
                                            {role.type === 'system' ? <Lock className="w-3 h-3 text-muted-foreground" /> : <Unlock className="w-3 h-3 text-muted-foreground" />}
                                        </div>
                                        <div className="flex items-center justify-between mt-1">
                                            <p className="text-xs text-muted-foreground truncate pr-2">{role.description}</p>
                                            <Badge variant="secondary" className="text-[10px] tabular-nums">{role.users} users</Badge>
                                        </div>
                                    </button>
                                ))
                            )}
                        </CardContent>
                    </Card>
                </div>

                <div className="md:col-span-2">
                    <Card className="border-0 shadow-md h-full">
                        {selectedRoleId ? (
                            <>
                                <CardHeader>
                                    <CardTitle className="text-base">{selectedRole?.name} Permissions</CardTitle>
                                    <CardDescription>Configure access overrides for this role.</CardDescription>
                                </CardHeader>
                                <CardContent>
                                    {isLoadingPermissions ? (
                                        <div className="flex justify-center p-8"><Loader2 className="w-8 h-8 animate-spin text-muted-foreground" /></div>
                                    ) : permissionsError ? (
                                        <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-6 text-center space-y-3">
                                            <AlertCircle className="w-6 h-6 text-red-300 mx-auto" />
                                            <p className="text-sm text-red-200">Could not load permissions for this role. Saving is disabled to prevent overwriting live rules.</p>
                                            <Button size="sm" variant="outline" disabled={isFetchingPermissions} onClick={() => void refetchPermissions()}>
                                                {isFetchingPermissions ? 'Retrying...' : 'Retry'}
                                            </Button>
                                        </div>
                                    ) : (
                                        <>
                                            <Table>
                                                <TableHeader>
                                                    <TableRow>
                                                        <TableHead>Resource</TableHead>
                                                        <TableHead className="text-center">View</TableHead>
                                                        <TableHead className="text-center">Create</TableHead>
                                                        <TableHead className="text-center">Edit</TableHead>
                                                        <TableHead className="text-center">Delete</TableHead>
                                                    </TableRow>
                                                </TableHeader>
                                                <TableBody>
                                                    {['Users', 'Courses', 'Chapters', 'Problems', 'Finance', 'Settings'].map((resource) => (
                                                        <TableRow key={resource}>
                                                            <TableCell className="font-medium">{resource}</TableCell>
                                                            {['view', 'create', 'edit', 'delete'].map((action) => (
                                                                <TableCell key={action} className="text-center">
                                                                    <input 
                                                                        type="checkbox" 
                                                                        aria-label={`${resource} ${action}`}
                                                                        className="w-4 h-4 rounded border-border bg-background accent-primary focus:ring-primary"
                                                                        checked={getPerm(resource, `can_${action}`)}
                                                                        onChange={(e) => handleCheckboxChange(resource, `can_${action}`, e.target.checked)}
                                                                        disabled={selectedRole?.type === 'system'}
                                                                    />
                                                                </TableCell>
                                                            ))}
                                                        </TableRow>
                                                    ))}
                                                </TableBody>
                                            </Table>
                                            
                                            <div className="mt-6 flex justify-end">
                                                <Button 
                                                    onClick={() => updateMutation.mutate()} 
                                                    disabled={updateMutation.isPending || permissionsError || selectedRole?.type === 'system'}
                                                >
                                                    {updateMutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                                                    Save Permissions
                                                </Button>
                                            </div>
                                        </>
                                    )}
                                </CardContent>
                            </>
                        ) : (
                            <div className="h-full flex flex-col items-center justify-center p-8 text-muted-foreground">
                                <Shield className="w-12 h-12 mb-4 opacity-20" />
                                <p>Select a role from the left to manage permissions</p>
                            </div>
                        )}
                    </Card>
                </div>
            </div>
        </div>
    );
}
