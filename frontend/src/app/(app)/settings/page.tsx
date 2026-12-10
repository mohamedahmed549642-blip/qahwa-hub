'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatDate, formatMoney } from '@/lib/format';
import { Badge, Button, Card, Input, PageHeader, Spinner, Textarea } from '@/components/ui';

interface TenantProfile {
  id: string;
  businessName: string;
  currency: string;
  phone: string | null;
  address: string | null;
  receiptFooter: string | null;
  subscriptionStatus: string;
  trialEndsAt: string | null;
  renewalDate: string | null;
  plan: { id: string; code: string; name: string; price: number; maxEmployees: number } | null;
}

interface Plan {
  id: string;
  code: string;
  name: string;
  price: number;
  maxEmployees: number;
  features: string;
}

interface SubscriptionInfo {
  status: string;
  trialEndsAt: string | null;
  renewalDate: string | null;
  currentPlan: Plan | null;
  plans: Plan[];
}

export default function SettingsPage() {
  const { refreshUser } = useAuth();
  const { t } = useTranslation();
  const [profile, setProfile] = useState<TenantProfile | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [businessName, setBusinessName] = useState('');
  const [currency, setCurrency] = useState('EGP');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [receiptFooter, setReceiptFooter] = useState('');

  const load = useCallback(async () => {
    try {
      const [profileData, subscriptionData] = await Promise.all([
        api.get<TenantProfile>('/tenants/me'),
        api.get<SubscriptionInfo>('/tenants/me/subscription'),
      ]);
      setProfile(profileData);
      setSubscription(subscriptionData);
      setBusinessName(profileData.businessName);
      setCurrency(profileData.currency);
      setPhone(profileData.phone ?? '');
      setAddress(profileData.address ?? '');
      setReceiptFooter(profileData.receiptFooter ?? '');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('settings.loadFailed'));
    }
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedMessage(null);
    try {
      await api.patch('/tenants/me', {
        businessName: businessName.trim(),
        currency: currency.trim(),
        phone: phone.trim() || undefined,
        address: address.trim() || undefined,
        receiptFooter: receiptFooter.trim() || undefined,
      });
      setSavedMessage(t('settings.settingsSaved'));
      await refreshUser();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.saveFailed'));
    } finally {
      setSaving(false);
    }
  }

  async function choosePlan(plan: Plan) {
    if (subscription?.currentPlan?.id === plan.id) return;
    if (!confirm(t('settings.planSwitchConfirm', { name: plan.name, price: formatMoney(plan.price) }))) return;
    try {
      await api.post('/tenants/me/subscription', { planId: plan.id });
      await load();
      await refreshUser();
    } catch (err) {
      alert(err instanceof Error ? err.message : t('settings.planChangeFailed'));
    }
  }

  if (!profile || !subscription) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Spinner />
      </div>
    );
  }

  return (
    <div>
      <PageHeader title={t('settings.title')} subtitle={t('settings.subtitle')} />

      {error && <p className="mb-3 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600">{error}</p>}
      {savedMessage && <p className="mb-3 rounded-lg bg-emerald-50 px-4 py-2 text-sm text-emerald-700">{savedMessage}</p>}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Business profile */}
        <Card className="p-5">
          <h2 className="mb-4 font-semibold text-slate-900">{t('settings.businessProfile')}</h2>
          <form onSubmit={saveProfile} className="space-y-4">
            <Input label={t('settings.businessName')} required value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
            <Input label={t('common.currency')} required value={currency} onChange={(e) => setCurrency(e.target.value)} placeholder="EGP" />
            <Input label={t('settings.phone')} value={phone} onChange={(e) => setPhone(e.target.value)} />
            <Textarea label={t('settings.address')} rows={2} value={address} onChange={(e) => setAddress(e.target.value)} />
            <Textarea
              label={t('settings.receiptFooter')}
              rows={2}
              value={receiptFooter}
              onChange={(e) => setReceiptFooter(e.target.value)}
              placeholder={t('settings.receiptFooterPlaceholder')}
            />
            <Button type="submit" disabled={saving}>{saving ? t('common.saving') : t('settings.saveSettings')}</Button>
          </form>
        </Card>

        {/* Subscription */}
        <div>
          <Card className="mb-4 p-5">
            <h2 className="mb-3 font-semibold text-slate-900">{t('settings.subscription')}</h2>
            <div className="flex items-center gap-3">
              <Badge tone={subscription.status === 'TRIAL' ? 'warning' : 'success'}>{subscription.status}</Badge>
              <p className="text-sm text-slate-700">
                {subscription.currentPlan ? subscription.currentPlan.name : t('settings.noPlan')}
                {subscription.currentPlan && ` — ${formatMoney(subscription.currentPlan.price)}${t('settings.perMonth')}`}
              </p>
            </div>
            <div className="mt-2 space-y-1 text-sm text-slate-500">
              {subscription.trialEndsAt && <p>{t('settings.trialEnds', { date: formatDate(subscription.trialEndsAt) })}</p>}
              {subscription.renewalDate && <p>{t('settings.renews', { date: formatDate(subscription.renewalDate) })}</p>}
            </div>
          </Card>

          <div className="grid gap-4 sm:grid-cols-3">
            {subscription.plans.map((plan) => {
              const isCurrent = subscription.currentPlan?.id === plan.id;
              return (
                <Card key={plan.id} className={`p-4 ${isCurrent ? 'border-brand ring-2 ring-brand/20' : ''}`}>
                  <p className="font-semibold text-slate-900">{plan.name}</p>
                  <p className="mt-1 text-xl font-bold text-brand-dark">
                    {formatMoney(plan.price)}
                    <span className="text-xs font-normal text-slate-400">{t('settings.perMonth')}</span>
                  </p>
                  <p className="mt-1 text-xs text-slate-500">{t('settings.upToEmployees', { count: plan.maxEmployees })}</p>
                  <ul className="mt-3 space-y-1 text-xs text-slate-600">
                    {plan.features.split(';').map((feature, index) => (
                      <li key={index}>• {feature.trim()}</li>
                    ))}
                  </ul>
                  <Button
                    className="mt-4 w-full"
                    variant={isCurrent ? 'secondary' : 'primary'}
                    disabled={isCurrent}
                    onClick={() => choosePlan(plan)}
                  >
                    {isCurrent ? t('settings.currentPlan') : t('settings.choose')}
                  </Button>
                </Card>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}