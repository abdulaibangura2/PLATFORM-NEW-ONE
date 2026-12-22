import React, { useState } from 'react';
import { View, Text } from 'react-native';
import { useQuery, useMutation } from '@tanstack/react-query';
import { cloudRequest } from '../api/cloud';
import { useAppStore } from '../store/useAppStore';
import { GradientButton } from './GradientButton';

export function SellerPayoutSettings() {
  const email = useAppStore(s => s.email);
  const query = useQuery({ queryKey: ['seller-payout-settings', email], queryFn: () => cloudRequest('/seller/payout-settings') });
  const [saved, setSaved] = useState(false);
  const save = useMutation({ mutationFn: (provider_id: string) => cloudRequest('/seller/payout-settings', { provider_id }),
    onSuccess: async () => { setSaved(true); await query.refetch(); } });
  return <View style={{ gap: 16 }}>
    <Text>Sales are sent to the phone number registered on your account. Select the wallet that receives money at this number.</Text>
    {query.isPending && <Text>Loading payout details…</Text>}
    {query.data && <><Text selectable>Registered phone: {query.data.phone}</Text>
      <Text>Selected wallet: {query.data.provider_id === 'm17' ? 'Orange Money' : query.data.provider_id === 'm18' ? 'Afrimoney' : 'Not configured'}</Text>
      <GradientButton title="Use Orange Money" loading={save.isPending} onPress={() => save.mutate('m17')}/>
      <GradientButton title="Use Afrimoney" loading={save.isPending} onPress={() => save.mutate('m18')}/></>}
    {(query.error || save.error) && <Text accessibilityRole="alert">{query.error?.message || save.error?.message}</Text>}
    {saved && <Text accessibilityLiveRegion="polite">Payout wallet saved. Existing payment destinations remain unchanged.</Text>}
  </View>;
}
