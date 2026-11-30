import React, { useState } from 'react';
import { View, Text, Pressable, TextInput, StyleSheet } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SellerSheet } from './SellerUI';
import { GradientButton } from './GradientButton';
import { parseSellerDate } from '../store/useSellerStore';

const pad = (n: number) => String(n).padStart(2, '0');
export function AuctionDatePicker({ label, value, onChange, onBlur, error, minimum }: {
  label: string; value: string; onChange: (value: string) => void; onBlur: () => void;
  error?: string; minimum: number;
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(new Date());
  const [month, setMonth] = useState(new Date());
  const [hour, setHour] = useState('12');
  const [minute, setMinute] = useState('00');
  const [pickerError, setPickerError] = useState('');
  const close = () => { setOpen(false); onBlur(); };
  const show = () => {
    const parsed = parseSellerDate(value);
    const initial = new Date(Number.isFinite(parsed) && parsed > minimum ? parsed : Math.ceil((minimum + 60000) / 60000) * 60000);
    setSelected(initial); setMonth(new Date(initial.getFullYear(), initial.getMonth(), 1));
    setHour(pad(initial.getHours())); setMinute(pad(initial.getMinutes())); setPickerError(''); setOpen(true);
  };
  const first = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const minDay = new Date(minimum); minDay.setHours(0, 0, 0, 0);
  const previousMonthEnd = new Date(month.getFullYear(), month.getMonth(), 0, 23, 59, 59);
  const save = () => {
    if (!/^\d{1,2}$/.test(hour) || !/^\d{1,2}$/.test(minute) || Number(hour) > 23 || Number(minute) > 59) {
      setPickerError('Enter an hour from 00 to 23 and minutes from 00 to 59.'); return;
    }
    const formatted = `${selected.getFullYear()}-${pad(selected.getMonth()+1)}-${pad(selected.getDate())} ${pad(Number(hour))}:${pad(Number(minute))}`;
    const timestamp = parseSellerDate(formatted);
    if (!Number.isFinite(timestamp)) { setPickerError('This local time is unavailable. Choose another time.'); return; }
    if (timestamp <= Math.max(minimum, Date.now())) { setPickerError('Choose a time after the minimum shown below.'); return; }
    onChange(formatted); close();
  };
  return <View style={s.field}>
    <Text style={s.label}>{label}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={`Choose ${label}`} onPress={show} style={[s.trigger, error && s.invalid]}>
      <Ionicons name="calendar-outline" size={21} color="#16824e" /><Text style={s.value}>{value || 'Choose date and time'}</Text><Ionicons name="chevron-down" size={18} color="#697586" />
    </Pressable>
    {error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    <SellerSheet title={label} visible={open} onClose={close}>
      <View style={s.monthRow}>
        <Pressable disabled={previousMonthEnd < minDay} accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth()-1, 1))} style={s.arrow}><Ionicons name="chevron-back" size={23} color={previousMonthEnd < minDay ? '#cbd2d9' : '#16824e'} /></Pressable>
        <Text accessibilityLiveRegion="polite" style={s.month}>{month.toLocaleDateString('en-US', {month:'long',year:'numeric'})}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth()+1, 1))} style={s.arrow}><Ionicons name="chevron-forward" size={23} color="#16824e" /></Pressable>
      </View>
      <View style={s.grid}>{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(day => <Text key={day} style={s.weekday}>{day}</Text>)}
        {Array.from({length:first}, (_,i) => <View key={`blank-${i}`} style={s.cell} />)}
        {Array.from({length:days}, (_,i) => {
          const day = new Date(month.getFullYear(),month.getMonth(),i+1);
          const disabled = day < minDay;
          const active = day.getFullYear() === selected.getFullYear() && day.getMonth() === selected.getMonth() && day.getDate() === selected.getDate();
          return <Pressable key={i} accessibilityRole="button" accessibilityLabel={day.toLocaleDateString('en-US',{dateStyle:'full'})} accessibilityState={{disabled,selected:active}} disabled={disabled} onPress={() => {setSelected(day);setPickerError('');}} style={[s.cell, active && s.active]}><Text style={[s.day, disabled && s.disabled, active && s.activeText]}>{i+1}</Text></Pressable>;
        })}
      </View>
      <Text style={s.label}>Time (24-hour clock)</Text>
      <View style={s.timeRow}><View style={s.timeField}><Text style={s.help}>Hour</Text><TextInput accessibilityLabel={`${label} hour`} keyboardType="number-pad" maxLength={2} value={hour} onChangeText={v => {setHour(v.replace(/\D/g,''));setPickerError('');}} style={s.timeInput} /></View><Text style={s.month}>:</Text><View style={s.timeField}><Text style={s.help}>Minute</Text><TextInput accessibilityLabel={`${label} minute`} keyboardType="number-pad" maxLength={2} value={minute} onChangeText={v => {setMinute(v.replace(/\D/g,''));setPickerError('');}} style={s.timeInput} /></View></View>
      <Text style={s.help}>Local time. Must be after {new Date(minimum).toLocaleString()}.</Text>
      {pickerError ? <Text accessibilityRole="alert" style={s.error}>{pickerError}</Text> : null}
      <View style={s.actions}><GradientButton square title="Confirm date and time" onPress={save} /><Pressable accessibilityRole="button" onPress={close} style={s.cancel}><Text style={s.cancelText}>Cancel</Text></Pressable></View>
    </SellerSheet>
  </View>;
}
const s = StyleSheet.create({
  field:{marginBottom:18},label:{fontSize:14,fontWeight:'600',color:'#293443',marginBottom:9},
  trigger:{flexDirection:'row',alignItems:'center',gap:10,borderWidth:1,borderColor:'#dce2e8',borderRadius:10,padding:14,backgroundColor:'#fbfcfd',minHeight:54},
  value:{flex:1,fontSize:16,color:'#171827'},invalid:{borderColor:'#c72b56'},error:{color:'#b42346',fontSize:12,lineHeight:18,marginTop:8},
  monthRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginBottom:12},month:{fontSize:17,fontWeight:'700',color:'#171827'},arrow:{padding:10},
  grid:{flexDirection:'row',flexWrap:'wrap',marginBottom:22},weekday:{width:'14.285714%',textAlign:'center',fontSize:11,color:'#697586',paddingVertical:10},
  cell:{width:'14.285714%',height:44,alignItems:'center',justifyContent:'center',borderRadius:9},day:{fontSize:15,color:'#293443'},disabled:{color:'#cbd2d9'},active:{backgroundColor:'#16824e'},activeText:{color:'white',fontWeight:'700'},
  timeRow:{flexDirection:'row',alignItems:'center',gap:12,marginBottom:12},timeField:{flex:1},timeInput:{borderWidth:1,borderColor:'#dce2e8',borderRadius:10,padding:12,fontSize:20,color:'#171827',textAlign:'center',marginTop:5},help:{fontSize:12,lineHeight:19,color:'#5e6a79'},actions:{marginTop:18},cancel:{padding:14,alignItems:'center'},cancelText:{color:'#16824e',fontWeight:'600'}
});
