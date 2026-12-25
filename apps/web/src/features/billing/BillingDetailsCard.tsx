import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { fetchBillingProfile, saveBillingProfile, GST_STATES, type BillingProfile } from './billing.service';

const EMPTY: BillingProfile = { legal_name: null, gstin: null, state_code: null, address: null };

/** Name, state and GSTIN printed on future invoices (a business GSTIN lets you claim input tax credit). */
export function BillingDetailsCard() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['billing-profile'], queryFn: fetchBillingProfile, retry: false });
  const [form, setForm] = useState<BillingProfile>(EMPTY);
  useEffect(() => { if (data) setForm(data); }, [data]);
  const save = useMutation({
    mutationFn: () => saveBillingProfile(form),
    onSuccess: (p) => { qc.setQueryData(['billing-profile'], p); setForm(p); toast.success('Billing details saved — they appear on your next invoices'); },
    onError: (e: Error) => toast.error(e.message || 'Could not save your billing details'),
  });
  const set = (k: keyof BillingProfile) => (v: string) => setForm((f) => ({ ...f, [k]: v || null }));

  return (
    <section aria-labelledby="billing-details-heading" className="space-y-4 border-t border-border pt-6">
      <div>
        <h2 id="billing-details-heading" className="font-display text-[22px] leading-[28px] font-semibold tracking-[-0.015em] text-foreground flex items-center gap-2">
          <Building2 className="w-5 h-5 text-muted-foreground" aria-hidden="true" /> Billing details
        </h2>
        <p className="text-sm text-muted-foreground mt-0.5">Printed on your GST invoices. Add your GSTIN if buying for a business.</p>
      </div>
      <form className="grid sm:grid-cols-2 gap-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div className="space-y-1.5">
          <Label htmlFor="bill-name">Name on invoice</Label>
          <Input id="bill-name" maxLength={120} className="min-h-11" value={form.legal_name ?? ''} onChange={(e) => set('legal_name')(e.target.value)} placeholder="Your name or company" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="bill-state">State</Label>
          <select id="bill-state" value={form.state_code ?? ''} onChange={(e) => set('state_code')(e.target.value)}
            className="w-full min-h-11 rounded-md border border-input bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <option value="">Select your state</option>
            {GST_STATES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="bill-gstin">GSTIN (optional)</Label>
          <Input id="bill-gstin" maxLength={15} className="min-h-11" value={form.gstin ?? ''} onChange={(e) => set('gstin')(e.target.value.toUpperCase())} placeholder="29ABCDE1234F1Z5" />
          <p className="text-[13px] text-muted-foreground">15-character alphanumeric tax ID.</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="bill-address">Address (optional)</Label>
          <Input id="bill-address" maxLength={300} className="min-h-11" value={form.address ?? ''} onChange={(e) => set('address')(e.target.value)} placeholder="City, PIN" />
        </div>
        <div className="sm:col-span-2 flex justify-end pt-1">
          <button type="submit" disabled={save.isPending} className="inline-flex min-h-11 items-center rounded-full border border-border px-6 text-sm font-semibold text-foreground hover:bg-secondary disabled:opacity-60">
            {save.isPending ? 'Saving…' : 'Save billing details'}
          </button>
        </div>
      </form>
    </section>
  );
}
