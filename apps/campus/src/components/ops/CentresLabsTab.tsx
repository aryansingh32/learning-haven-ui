import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Building2, Monitor, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { api, del, patch, post } from '@/api/client';
import { EmptyState, ErrorNote } from '@/components/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FieldError, OpsSkeleton, ROOM_TYPE_LABEL, WORKSTATION_STATUS_VARIANT } from './OpsPrimitives';
import type { ExamCentre, ExamRoom, ExamWorkstation, OpsOptions, RoomType, WorkstationStatus } from './types';

export function CentresLabsTab({
  orgId,
  options,
  centres,
  rooms,
  canManageInfra,
}: {
  orgId: string;
  options: OpsOptions;
  centres: ExamCentre[];
  rooms: ExamRoom[];
  canManageInfra: boolean;
}) {
  const qc = useQueryClient();
  const [centreName, setCentreName] = useState('');
  const [centreCode, setCentreCode] = useState('');
  const [centreCampusId, setCentreCampusId] = useState('');
  const [centreAddress, setCentreAddress] = useState('');
  const [centreErr, setCentreErr] = useState<string | null>(null);

  const [roomCentreId, setRoomCentreId] = useState('');
  const [roomName, setRoomName] = useState('');
  const [roomCode, setRoomCode] = useState('');
  const [roomType, setRoomType] = useState<RoomType>('hall');
  const [roomCapacity, setRoomCapacity] = useState('40');
  const [roomWorkstations, setRoomWorkstations] = useState('0');
  const [roomErr, setRoomErr] = useState<string | null>(null);

  const [selectedRoomId, setSelectedRoomId] = useState('');
  const [wsPrefix, setWsPrefix] = useState('PC');
  const [wsCount, setWsCount] = useState('10');

  const wsQuery = useQuery({
    queryKey: ['ops-workstations', orgId, selectedRoomId],
    queryFn: () => api<ExamWorkstation[]>(`/orgs/${orgId}/ops/rooms/${selectedRoomId}/workstations`),
    enabled: Boolean(selectedRoomId),
  });

  const createCentre = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/ops/centres`, {
        name: centreName.trim(),
        code: centreCode.trim(),
        campusId: centreCampusId || null,
        address: centreAddress.trim() || null,
      }),
    onSuccess: () => {
      toast.success('Exam centre created.');
      setCentreName('');
      setCentreCode('');
      setCentreAddress('');
      setCentreErr(null);
      void qc.invalidateQueries({ queryKey: ['ops-centres', orgId] });
    },
    onError: (e) => setCentreErr(e instanceof Error ? e.message : 'Failed to create centre.'),
  });

  const archiveCentre = useMutation({
    mutationFn: (id: string) => del(`/orgs/${orgId}/ops/centres/${id}`),
    onSuccess: () => {
      toast.success('Centre archived.');
      void qc.invalidateQueries({ queryKey: ['ops-centres', orgId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Archive failed.'),
  });

  const createRoom = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/ops/rooms`, {
        centreId: roomCentreId,
        name: roomName.trim(),
        code: roomCode.trim(),
        roomType,
        seatingCapacity: Number(roomCapacity),
        workstationCount: Number(roomWorkstations) || 0,
      }),
    onSuccess: () => {
      toast.success('Room / lab added.');
      setRoomName('');
      setRoomCode('');
      setRoomErr(null);
      void qc.invalidateQueries({ queryKey: ['ops-rooms', orgId] });
      void qc.invalidateQueries({ queryKey: ['ops-centres', orgId] });
    },
    onError: (e) => setRoomErr(e instanceof Error ? e.message : 'Failed to add room.'),
  });

  const bulkWorkstations = useMutation({
    mutationFn: () =>
      post(`/orgs/${orgId}/ops/rooms/${selectedRoomId}/workstations`, {
        prefix: wsPrefix.trim() || 'WS',
        count: Number(wsCount),
        startIndex: (wsQuery.data?.length ?? 0) + 1,
      }),
    onSuccess: () => {
      toast.success('Workstations added.');
      void qc.invalidateQueries({ queryKey: ['ops-workstations', orgId, selectedRoomId] });
      void qc.invalidateQueries({ queryKey: ['ops-rooms', orgId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to add workstations.'),
  });

  const updateWsStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: WorkstationStatus }) =>
      patch(`/orgs/${orgId}/ops/workstations/${id}`, { status }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['ops-workstations', orgId, selectedRoomId] });
      void qc.invalidateQueries({ queryKey: ['ops-rooms', orgId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Status update failed.'),
  });

  function submitCentre(e: FormEvent) {
    e.preventDefault();
    if (!centreName.trim() || !centreCode.trim()) return setCentreErr('Name and code are required.');
    createCentre.mutate();
  }

  function submitRoom(e: FormEvent) {
    e.preventDefault();
    if (!roomCentreId || !roomName.trim() || !roomCode.trim()) return setRoomErr('Centre, name, and code are required.');
    if (Number(roomCapacity) < 1) return setRoomErr('Capacity must be at least 1.');
    createRoom.mutate();
  }

  return (
    <div className="space-y-6">
      {/* Centres */}
      <section className="rounded-lg border bg-card p-4 space-y-4">
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-muted-foreground" />
          <h2 className="text-base font-semibold">Exam Centres</h2>
        </div>

        {canManageInfra && (
          <form onSubmit={submitCentre} className="grid grid-cols-1 gap-3 rounded-md border bg-muted/20 p-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-1">
              <Label htmlFor="ctr-name">Name</Label>
              <Input id="ctr-name" className="min-h-11" value={centreName} onChange={(e) => setCentreName(e.target.value)} placeholder="North Block" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ctr-code">Code</Label>
              <Input id="ctr-code" className="min-h-11" value={centreCode} onChange={(e) => setCentreCode(e.target.value)} placeholder="NB-01" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ctr-campus">Campus</Label>
              <select
                id="ctr-campus"
                value={centreCampusId}
                onChange={(e) => setCentreCampusId(e.target.value)}
                className="flex min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="">Unlinked</option>
                {options.campuses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="ctr-addr">Address</Label>
              <Input id="ctr-addr" className="min-h-11" value={centreAddress} onChange={(e) => setCentreAddress(e.target.value)} placeholder="Building / wing" />
            </div>
            <div className="flex items-end">
              <Button type="submit" className="min-h-11 w-full" disabled={createCentre.isPending}>
                <Plus className="mr-1.5 h-4 w-4" />
                Add Centre
              </Button>
            </div>
            <div className="sm:col-span-2 lg:col-span-5">
              <FieldError id="ctr-err" error={centreErr} />
            </div>
          </form>
        )}

        {centres.length === 0 ? (
          <EmptyState title="No exam centres yet">Add an exam centre to organize halls, classrooms, and computer labs.</EmptyState>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {centres.map((c) => (
              <div key={c.id} className="rounded-lg border p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold">{c.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {c.code} {c.campusName ? `· ${c.campusName}` : ''}
                    </div>
                  </div>
                  <Badge variant={c.status === 'active' ? 'success' : 'secondary'}>{c.status}</Badge>
                </div>
                {c.address && <p className="text-xs text-muted-foreground">{c.address}</p>}
                <div className="flex flex-wrap gap-3 text-xs tabular-nums text-muted-foreground">
                  <span>{c.roomCount} rooms</span>
                  <span>{c.totalCapacity} seats</span>
                  <span>{c.totalWorkstations} workstations</span>
                </div>
                {canManageInfra && c.status === 'active' && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-11"
                    onClick={() => archiveCentre.mutate(c.id)}
                    aria-label={`Archive centre ${c.name}`}
                  >
                    <Archive className="mr-1.5 h-3.5 w-3.5" />
                    Archive
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Rooms & Labs */}
      <section className="rounded-lg border bg-card p-4 space-y-4">
        <h2 className="text-base font-semibold">Exam Rooms & Computer Labs</h2>
        {canManageInfra && (
          <form onSubmit={submitRoom} className="grid grid-cols-1 gap-3 rounded-md border bg-muted/20 p-3 sm:grid-cols-2 lg:grid-cols-6">
            <div className="space-y-1">
              <Label htmlFor="rm-centre">Centre</Label>
              <select
                id="rm-centre"
                value={roomCentreId}
                onChange={(e) => setRoomCentreId(e.target.value)}
                className="flex min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="">Choose…</option>
                {centres.filter((c) => c.status === 'active').map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="rm-name">Room Name</Label>
              <Input id="rm-name" className="min-h-11" value={roomName} onChange={(e) => setRoomName(e.target.value)} placeholder="Lab 101" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rm-code">Code</Label>
              <Input id="rm-code" className="min-h-11" value={roomCode} onChange={(e) => setRoomCode(e.target.value)} placeholder="L101" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rm-type">Type</Label>
              <select
                id="rm-type"
                value={roomType}
                onChange={(e) => setRoomType(e.target.value as RoomType)}
                className="flex min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="hall">Exam Hall</option>
                <option value="computer_lab">Computer Lab</option>
                <option value="classroom">Classroom</option>
                <option value="viva_room">Viva Room</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="rm-cap">Seats</Label>
                <Input id="rm-cap" type="number" min={1} className="min-h-11" value={roomCapacity} onChange={(e) => setRoomCapacity(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="rm-ws">PCs</Label>
                <Input id="rm-ws" type="number" min={0} className="min-h-11" value={roomWorkstations} onChange={(e) => setRoomWorkstations(e.target.value)} />
              </div>
            </div>
            <div className="flex items-end">
              <Button type="submit" className="min-h-11 w-full" disabled={createRoom.isPending}>
                <Plus className="mr-1.5 h-4 w-4" />
                Add Room
              </Button>
            </div>
            <div className="sm:col-span-2 lg:col-span-6">
              <FieldError id="rm-err" error={roomErr} />
            </div>
          </form>
        )}

        {rooms.length === 0 ? (
          <EmptyState title="No rooms configured">Add halls or computer labs under an exam centre.</EmptyState>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full min-w-[680px] text-sm">
              <thead className="border-b bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Room</th>
                  <th className="px-4 py-3">Centre</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3 text-right">Capacity</th>
                  <th className="px-4 py-3 text-right">Workstations</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rooms.map((r) => (
                  <tr key={r.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3">
                      <div className="font-medium">{r.name}</div>
                      <div className="text-xs text-muted-foreground">{r.code}</div>
                    </td>
                    <td className="px-4 py-3">{r.centreName}</td>
                    <td className="px-4 py-3">{ROOM_TYPE_LABEL[r.roomType]}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{r.seatingCapacity}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {r.activeWorkstations} / {r.registeredWorkstations} active
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={r.status === 'active' ? 'success' : r.status === 'maintenance' ? 'warning' : 'secondary'}>
                        {r.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        type="button"
                        variant={selectedRoomId === r.id ? 'default' : 'outline'}
                        size="sm"
                        className="min-h-11"
                        onClick={() => setSelectedRoomId(r.id)}
                      >
                        <Monitor className="mr-1.5 h-3.5 w-3.5" />
                        Workstations
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Workstations panel */}
      {selectedRoomId && (
        <section className="rounded-lg border bg-card p-4 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">
                Workstations — {rooms.find((r) => r.id === selectedRoomId)?.name}
              </h2>
              <p className="text-xs text-muted-foreground">Track PC availability for lab practical auto-seating.</p>
            </div>
            {canManageInfra && (
              <div className="flex flex-wrap items-end gap-2">
                <div className="space-y-1">
                  <Label htmlFor="ws-prefix">Prefix</Label>
                  <Input id="ws-prefix" className="min-h-11 w-24" value={wsPrefix} onChange={(e) => setWsPrefix(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ws-count">Count</Label>
                  <Input id="ws-count" type="number" min={1} max={200} className="min-h-11 w-24" value={wsCount} onChange={(e) => setWsCount(e.target.value)} />
                </div>
                <Button type="button" className="min-h-11" onClick={() => bulkWorkstations.mutate()} disabled={bulkWorkstations.isPending}>
                  Generate PCs
                </Button>
              </div>
            )}
          </div>

          {wsQuery.isLoading ? (
            <OpsSkeleton rows={3} />
          ) : wsQuery.error ? (
            <ErrorNote error={wsQuery.error} onRetry={() => void wsQuery.refetch()} />
          ) : !wsQuery.data?.length ? (
            <EmptyState title="No workstations registered">Use Generate PCs to add lab terminals for seating assignment.</EmptyState>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              {wsQuery.data.map((ws) => (
                <div key={ws.id} className="rounded-md border p-3 space-y-2">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-xs font-semibold">{ws.label}</span>
                    <Badge variant={WORKSTATION_STATUS_VARIANT[ws.status]}>{ws.status}</Badge>
                  </div>
                  {canManageInfra && (
                    <select
                      aria-label={`Status for workstation ${ws.label}`}
                      value={ws.status}
                      onChange={(e) => updateWsStatus.mutate({ id: ws.id, status: e.target.value as WorkstationStatus })}
                      className="flex min-h-9 w-full rounded border border-input bg-background px-2 text-xs"
                    >
                      <option value="active">Active</option>
                      <option value="maintenance">Maintenance</option>
                      <option value="offline">Offline</option>
                    </select>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
