/** TanStack Query hooks for the caregiver app (typed via the generated OpenAPI client). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api, unwrap, useAuth, type AlertOut, type DeviceOut, type EventOut, type HouseholdOut, type MemberOut, type WeeklySummaryOut } from '@/lib/api';
import { connectHouseholdFeed } from '@/lib/ws';

export const qk = {
  households: ['households'] as const,
  household: (id: number) => ['household', id] as const,
  devices: (id: number) => ['household', id, 'devices'] as const,
  events: (id: number) => ['household', id, 'events'] as const,
  alerts: (id: number) => ['household', id, 'alerts'] as const,
  members: (id: number) => ['household', id, 'members'] as const,
  summary: (id: number) => ['household', id, 'summary'] as const,
  consent: (id: number) => ['household', id, 'consent'] as const,
};

export function useHouseholds() {
  const token = useAuth((s) => s.token);
  return useQuery({
    queryKey: qk.households,
    enabled: !!token,
    queryFn: async (): Promise<HouseholdOut[]> => unwrap(await api.GET('/api/households')),
  });
}

export function useHousehold(id: number) {
  return useQuery({
    queryKey: qk.household(id),
    queryFn: async (): Promise<HouseholdOut> => unwrap(await api.GET('/api/households/{household_id}', { params: { path: { household_id: id } } })),
  });
}

export function useDevices(id: number) {
  return useQuery({
    queryKey: qk.devices(id),
    queryFn: async (): Promise<DeviceOut[]> => unwrap(await api.GET('/api/households/{household_id}/devices', { params: { path: { household_id: id } } })),
  });
}

export function useEvents(id: number) {
  return useQuery({
    queryKey: qk.events(id),
    queryFn: async (): Promise<EventOut[]> =>
      unwrap(await api.GET('/api/households/{household_id}/events', { params: { path: { household_id: id }, query: { limit: 40 } } })),
  });
}

export function useActiveAlerts(id: number) {
  return useQuery({
    queryKey: qk.alerts(id),
    queryFn: async (): Promise<AlertOut[]> =>
      unwrap(await api.GET('/api/households/{household_id}/alerts', { params: { path: { household_id: id }, query: { status: 'active' } } })),
  });
}

export function useMembers(id: number) {
  return useQuery({
    queryKey: qk.members(id),
    queryFn: async (): Promise<MemberOut[]> => unwrap(await api.GET('/api/households/{household_id}/members', { params: { path: { household_id: id } } })),
  });
}

export function useSummary(id: number) {
  return useQuery({
    queryKey: qk.summary(id),
    queryFn: async (): Promise<WeeklySummaryOut> =>
      unwrap(await api.GET('/api/households/{household_id}/summary/weekly', { params: { path: { household_id: id } } })),
  });
}

export function useConsent(id: number) {
  return useQuery({
    queryKey: qk.consent(id),
    queryFn: async () => unwrap(await api.GET('/api/households/{household_id}/consent', { params: { path: { household_id: id } } })),
  });
}

export function useAcknowledge(householdId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ alertId, kind }: { alertId: number; kind: 'acknowledge' | 'calling' | 'false_alarm' }) =>
      unwrap(await api.POST('/api/alerts/{alert_id}/acknowledge', { params: { path: { alert_id: alertId } }, body: { kind } })),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.alerts(householdId) });
      void qc.invalidateQueries({ queryKey: qk.events(householdId) });
    },
  });
}

export function useUpdateMember(householdId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ memberId, patch }: { memberId: number; patch: Record<string, unknown> }) =>
      unwrap(await api.PATCH('/api/households/{household_id}/members/{member_id}', { params: { path: { household_id: householdId, member_id: memberId } }, body: patch })),
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.members(householdId) }),
  });
}

export function useReorderMembers(householdId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (ids: number[]) =>
      unwrap(await api.PUT('/api/households/{household_id}/members/order', { params: { path: { household_id: householdId } }, body: { member_ids: ids } })),
    onSuccess: (data) => qc.setQueryData(qk.members(householdId), data),
  });
}

export function useAddMember(householdId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { display_name: string; email?: string | null; phone?: string | null; relationship?: string }) =>
      unwrap(await api.POST('/api/households/{household_id}/members', { params: { path: { household_id: householdId } }, body: { relationship: '', receives_alerts: true, weekly_summary: true, ...body, role: 'caregiver' } })),
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.members(householdId) }),
  });
}

export function useRecordConsent(householdId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { parent_name: string; method: 'in_person' | 'phone' | 'video'; notes?: string }) =>
      unwrap(await api.POST('/api/households/{household_id}/consent', { params: { path: { household_id: householdId } }, body: { ...body, confirm_explained: true } })),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.consent(householdId) });
      void qc.invalidateQueries({ queryKey: qk.household(householdId) });
      void qc.invalidateQueries({ queryKey: qk.events(householdId) });
    },
  });
}

export function useTestAlert(householdId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (deviceId: number) => unwrap(await api.POST('/api/devices/{device_id}/test-alert', { params: { path: { device_id: deviceId } } })),
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.events(householdId) }),
  });
}

/**
 * Live updates: the household WebSocket invalidates the relevant queries
 * (throttled), so the dashboard stays current without polling.
 */
export function useLiveHousehold(householdId: number): 'open' | 'closed' {
  const token = useAuth((s) => s.token);
  const qc = useQueryClient();
  const [status, setStatus] = useState<'open' | 'closed'>('closed');
  const pending = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!token) return;
    const flush = () => {
      timer.current = null;
      for (const key of pending.current) {
        if (key === 'events') void qc.invalidateQueries({ queryKey: qk.events(householdId) });
        if (key === 'alerts') {
          void qc.invalidateQueries({ queryKey: qk.alerts(householdId) });
          void qc.invalidateQueries({ queryKey: qk.households });
        }
        if (key === 'devices') {
          void qc.invalidateQueries({ queryKey: qk.devices(householdId) });
          void qc.invalidateQueries({ queryKey: qk.households });
        }
      }
      pending.current.clear();
    };
    const close = connectHouseholdFeed(
      householdId,
      token,
      (m) => {
        if (m.type === 'event') pending.current.add('events');
        else if (m.type === 'alert') pending.current.add('alerts');
        else if (m.type === 'device') pending.current.add('devices');
        else return;
        if (!timer.current) timer.current = setTimeout(flush, 600);
      },
      setStatus,
    );
    return () => {
      close();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [householdId, token, qc]);
  return status;
}
