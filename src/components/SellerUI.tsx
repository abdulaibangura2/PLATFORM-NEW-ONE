import React from 'react';
import { View, Text, Pressable, TextInput, StyleSheet, Modal, ScrollView, KeyboardAvoidingView, Platform, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors } from '../theme';
export function SellerRow({
  label,
  value,
  onPress,
  children
}: {
  label: string;
  value?: string;
  onPress?: () => void;
  children?: React.ReactNode;
}) {
  const content = <><View style={{
      flex: 1
    }}><Text style={ss.label}>{label}</Text>{value !== undefined && <Text style={ss.value}>{value}</Text>}{children}</View>{onPress && <Ionicons name="chevron-forward" size={18} color="#61C78E" />}</>;
  return onPress ? <Pressable accessibilityRole="button" onPress={onPress} style={ss.row}>{content}</Pressable> : <View style={ss.row}>{content}</View>;
}
export function SellerInput({
  label,
  value,
  onChange,
  onBlur,
  error,
  numeric = false,
  placeholder,
  inputStyle,
  labelStyle,
  containerStyle
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  error?: string;
  numeric?: boolean;
  placeholder?: string;
  inputStyle?: StyleProp<TextStyle>;
  labelStyle?: StyleProp<TextStyle>;
  containerStyle?: StyleProp<ViewStyle>;
}) {
  return <View style={[ss.inputWrap, containerStyle]}><Text style={[ss.label, labelStyle]}>{label}</Text><TextInput accessibilityLabel={label} value={numeric ? value.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : value} onChangeText={text => onChange(numeric ? text.replace(/,/g, '') : text)} onBlur={onBlur} keyboardType={numeric ? 'number-pad' : 'default'} placeholder={placeholder} placeholderTextColor={colors.muted} style={[ss.input, inputStyle]} />{error && <Text style={ss.error}>{error}</Text>}</View>;
}
export function SellerSheet({
  title,
  visible,
  onClose,
  children
}: {
  title: string;
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}><KeyboardAvoidingView style={ss.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><View style={ss.sheet}><View style={ss.sheetHeader}><Text style={ss.heading}>{title}</Text><Pressable accessibilityRole="button" accessibilityLabel="Close editor" onPress={onClose}><Ionicons name="close" color={colors.navy} size={24} /></Pressable></View><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{
          paddingBottom: 10
        }}>{children}</ScrollView></View></KeyboardAvoidingView></Modal>;
}
export const ss = StyleSheet.create({
  content: {
    paddingHorizontal: 22,
    paddingBottom: 24
  },
  heading: {
    flex: 1,
    color: colors.navy,
    fontSize: 19,
    fontWeight: '800'
  },
  label: {
    fontSize: 15,
    color: colors.navy,
    fontWeight: '700'
  },
  value: {
    fontSize: 17,
    color: colors.navy,
    fontWeight: '600',
    marginTop: 5,
    lineHeight: 21
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#edf0f8'
  },
  inputWrap: {
    marginBottom: 17
  },
  input: {
    color: colors.navy,
    fontSize: 17,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e7f3',
    minHeight: 50
  },
  error: {
    color: '#c72b56',
    fontSize: 14,
    lineHeight: 21,
    marginTop: 7
  },
  overlay: {
    flex: 1,
    backgroundColor: '#126B463d',
    justifyContent: 'center',
    padding: 24
  },
  sheet: {
    backgroundColor: 'white',
    borderRadius: 20,
    padding: 23,
    maxHeight: '90%'
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 15,
    marginBottom: 24
  }
});
