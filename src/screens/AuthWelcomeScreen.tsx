import { apiUrl } from '../api/cloud';
import { loginAccount } from '../api/loginAccount';
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, TextInput, Keyboard, KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppStore } from '../store/useAppStore';
import { colors } from '../theme';
import { LinearGradient } from 'expo-linear-gradient';

export function AuthWelcomeScreen() {
  const insets = useSafeAreaInsets();
  const navigate = useAppStore(s => s.navigate);
  const [email, setEmail] = useState('');
  const [showEmail, setShowEmail] = useState(false);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showLogin, setShowLogin] = useState(useAppStore.getState().screen === 'login');
  useEffect(() => { setShowEmail(false); }, [showLogin]);
  const [loginRole, setLoginRole] = useState<'customer' | 'seller'>('customer');
  const [loginError, setLoginError] = useState('');
  const [busy, setBusy] = useState(false);
  const loginInProgress = useRef(false);
  const [focusedField, setFocusedField] = useState<'email' | 'password' | null>(null);
  const passwordInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  async function login() {
    if (loginInProgress.current) return;
    loginInProgress.current = true;
    setBusy(true); setLoginError('');
    try {
      if (!apiUrl) throw new Error('Account service is not configured. Please contact support.');
      await loginAccount(email, password, loginRole);
    } catch(error) {setLoginError(error instanceof Error ? error.message : 'Could not log in.');}
    finally {setBusy(false); loginInProgress.current = false;}
  }

  return <SafeAreaView style={s.root}>
    {showLogin && <Pressable accessibilityRole="button" accessibilityLabel="Back to welcome" disabled={busy} onPress={() => {
      Keyboard.dismiss();
      setShowLogin(false);
      navigate('auth');
    }} style={[s.back, { top: insets.top + 8 }]}><Ionicons name="chevron-back" size={26} color={colors.navy} /></Pressable>}
    <KeyboardAvoidingView style={s.layout} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    <ScrollView contentContainerStyle={s.scrollContent} keyboardShouldPersistTaps="handled">
    <View style={s.content}>
      {showLogin && <View style={s.loginMark}><Ionicons name="bag-handle-outline" size={30} color="#16824E" /></View>}
      <Text accessibilityRole="header" style={s.title}>{showLogin ? 'Welcome back' : 'Welcome!'}</Text>
      <Text style={s.subtitle}>{showLogin ? 'Sign in to continue shopping and manage your orders.' : 'Your next great deal is just a tap away.'}</Text>
      {showLogin ? <View style={s.form}>
        <View style={s.field}><Text style={s.fieldLabel}>Email address</Text><View style={[s.input, focusedField === 'email' && s.inputFocused]}><Ionicons name="mail-outline" size={19} color="#000000" /><TextInput key={showEmail ? 'email-visible' : 'email-hidden'} accessibilityLabel="Email address" placeholder="you@example.com" placeholderTextColor="#8992A2" editable={!busy} autoComplete="off" textContentType="none" importantForAutofill="no" autoCorrect={false} returnKeyType="next" onSubmitEditing={() => passwordInput.current?.focus()} onFocus={() => setFocusedField('email')} onBlur={() => setFocusedField(null)} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="default" secureTextEntry={!showEmail} style={s.inputText} /><Pressable accessibilityRole="button" accessibilityLabel={showEmail ? 'Hide email address' : 'Show email address'} accessibilityState={{disabled:busy,selected:showEmail}} disabled={busy} style={s.eyeButton} onPress={() => setShowEmail(value => !value)}><Ionicons name={showEmail ? 'eye-off-outline' : 'eye-outline'} size={20} color="#667085" /></Pressable></View></View>
        <View style={s.field}><Text style={s.fieldLabel}>Password</Text><View style={[s.input, focusedField === 'password' && s.inputFocused]}><Ionicons name="lock-closed-outline" size={19} color="#000000" /><TextInput accessibilityLabel="Password" ref={passwordInput} placeholder="Enter your password" placeholderTextColor="#8992A2" editable={!busy} autoComplete="current-password" textContentType="password" returnKeyType="go" onSubmitEditing={login} onFocus={() => setFocusedField('password')} onBlur={() => setFocusedField(null)} value={password} onChangeText={setPassword} secureTextEntry={!showPassword} autoCapitalize="none" autoCorrect={false} style={s.inputText} /><Pressable accessibilityRole="button" accessibilityLabel={showPassword ? 'Hide password' : 'Show password'} style={s.eyeButton} onPress={() => setShowPassword(value => !value)}><Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={20} color="#667085" /></Pressable></View></View>
        <Pressable accessibilityRole="button" accessibilityState={{disabled:busy,busy}} style={({ pressed }) => [s.primary, pressed && s.buttonPressed, busy && s.buttonPressed]} disabled={busy} onPress={login}><LinearGradient colors={['#16824E', '#0B4F35', '#08442E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.primaryGradient}><Text style={s.primaryText}>{busy ? 'Signing in...' : 'Sign In'}</Text></LinearGradient></Pressable>
        {loginError !== '' && <Text accessibilityRole="alert" style={s.error}>{loginError}</Text>}
        <View style={s.footer}><Pressable accessibilityRole="button" accessibilityLabel="Sign up for an account" disabled={busy} onPress={() => navigate('buyer')}><Text style={s.small}>Don't have an account? <Text style={s.link}>Sign Up</Text></Text></Pressable></View>
      </View> : <View style={s.actions}>
        <Pressable accessibilityRole="button" onPress={() => setShowLogin(true)} style={({ pressed }) => [s.primary, pressed && s.buttonPressed]}><LinearGradient colors={['#16824E', '#0B4F35', '#08442E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.primaryGradient}><Text style={s.primaryText}>Log In</Text></LinearGradient></Pressable>
        <Pressable accessibilityRole="button" onPress={() => navigate('buyer')} style={({ pressed }) => [s.secondary, pressed && s.secondaryPressed]}><Text style={s.secondaryText}>Create Account</Text></Pressable>
      </View>}
    </View>
    {showLogin && <View accessible={false} pointerEvents="none" style={s.hiddenRoleSelector}><View style={s.roleFooter}><View style={s.roles} accessibilityRole="tablist" accessibilityLabel="Choose account type">
          <Pressable accessibilityRole="tab" accessibilityState={{ selected: loginRole === 'customer' }} onPress={() => setLoginRole('customer')} style={({ pressed }) => [s.roleButton, loginRole === 'customer' && s.roleSelected, pressed && s.rolePressed]}><Text style={[s.roleText, loginRole === 'customer' && s.roleTextSelected]}>Customer</Text></Pressable>
          <Pressable accessibilityRole="tab" accessibilityState={{ selected: loginRole === 'seller' }} onPress={() => setLoginRole('seller')} style={({ pressed }) => [s.roleButton, loginRole === 'seller' && s.roleSelected, pressed && s.rolePressed]}><Text style={[s.roleText, loginRole === 'seller' && s.roleTextSelected]}>Seller/Vendor</Text></Pressable>
        </View></View></View>}
    </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  back: { position: 'absolute', zIndex: 2, left: 20, width: 44, height: 44, borderRadius: 22, backgroundColor: '#F5F7F8', alignItems: 'center', justifyContent: 'center' },
  layout: { flex: 1 },
  scrollContent: { flexGrow: 1, justifyContent: 'center', paddingTop: 64, paddingBottom: 32 },
  content: { width:'100%', maxWidth: 440, alignSelf: 'center', paddingHorizontal: 24, paddingVertical: 24, alignItems: 'center' },
  loginMark: { width: 68, height: 68, borderRadius: 22, backgroundColor: '#EDF7F1', alignItems: 'center', justifyContent: 'center', marginBottom: 24 },
  field: { width: '100%' },
  fieldLabel: { fontSize: 13, fontWeight: '600', color: '#10162F', marginBottom: 9 },
  inputFocused: { borderColor: '#E0E6F4', boxShadow: '0 0 0 2px #DCE3ED', backgroundColor: '#FFFFFF' },
  eyeButton: { width: 44, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  error: { width: '100%', color: '#B42318', backgroundColor: '#FFF1EE', padding: 12, borderRadius: 10, fontSize: 13, lineHeight: 20 },
  roleFooter: { paddingHorizontal: 28, paddingTop: 24, paddingBottom: 24, alignItems: 'center' },
  hiddenRoleSelector: { display: 'none' },
  title: { fontSize: 26, lineHeight:34, color: colors.navy, fontWeight: '800', textAlign:'center' },
  subtitle: { marginTop: 10, color: '#667085', fontSize: 14, lineHeight: 22, textAlign: 'center', maxWidth: 300 },
  actions: { width: '100%', gap: 14, marginTop: 46, alignItems: 'center' },
  primary: { width: '100%', minHeight: 52, marginTop:8, borderRadius: 12, alignItems: 'stretch', justifyContent: 'center', alignSelf: 'center', overflow: 'hidden' },
  primaryGradient: { minHeight: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: 'white', fontWeight: '700', fontSize: 15 },
  secondary: { width: '70%', minHeight: 50, borderRadius: 28, borderWidth: 1.5, borderColor: colors.pink, alignItems: 'center', justifyContent: 'center', backgroundColor: 'white', alignSelf: 'center' },
  secondaryText: { color: colors.pink, fontWeight: '800', fontSize: 16 },
  form: { width: '100%', gap: 20, marginTop: 32, alignItems: 'center' },
  footer: {width:'100%', marginTop: 8},
  roles: { width: '100%', maxWidth: 232, flexDirection: 'row', justifyContent: 'center', gap: 8 },
  roleButton: { flex: 1, minHeight: 39, maxWidth: 112, borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: 'white', alignItems: 'center', justifyContent: 'center' },
  roleSelected: { backgroundColor: colors.pink, borderColor: colors.pink },
  rolePressed: { backgroundColor: '#0B4F35', borderColor: '#0B4F35' },
  buttonPressed: { opacity: 0.88 },
  secondaryPressed: { backgroundColor: '#e4f5eb', borderColor: colors.pink },
  roleText: { color: colors.navy, fontSize: 12, fontWeight: '600' },
  roleTextSelected: { color: 'white' },
  input: { width:'100%', minHeight: 52, borderWidth: 1, borderColor: '#DDE3E8', borderRadius: 12, backgroundColor: '#f8fafb', paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', gap: 12 },
  inputText: { flex: 1, color: colors.navy, fontSize: 14, minHeight: 50, paddingVertical: 12, outlineWidth: 0 },
  small: { textAlign: 'center', color: colors.navy, fontSize: 13, lineHeight:20, paddingHorizontal: 12, paddingBottom: 12 },
  link: { color: '#147A45', fontWeight: '700' }
});


