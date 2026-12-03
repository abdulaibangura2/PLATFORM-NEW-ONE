import { RegistrationPhoneField } from '../components/RegistrationPhoneField';
import { apiUrl, cloudAuth, cloudRequest } from '../api/cloud';
import { useSellerStore } from '../store/useSellerStore';
import React, { useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView, KeyboardAvoidingView, Platform, StyleSheet, Modal, Image } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Controller, useForm } from 'react-hook-form';
import Ionicons from '@expo/vector-icons/Ionicons';
import { GradientButton } from '../components/GradientButton';
import { useAppStore } from '../store/useAppStore';
import { colors } from '../theme';
import * as ImagePicker from 'expo-image-picker';
import { preserveProductImage } from '../store/inventoryStorage';
const sellerConditions = [
  '5% platform commission.',
  'No illegal business activities are allowed.',
  'No fake products are allowed.'
];
const sellerPrivacyNotice = 'Your registration details and any profile photo you provide are sent to the platform to create your account. Your business name and phone number are also submitted with your seller application.';
type Values = {
  name: string;
  business: string;
  email: string;
  phone: string;
  password: string;
  confirm: string;
  terms: boolean;
};
export function RegistrationScreen({
  seller = false
}: {
  seller?: boolean;
}) {
  const navigate = useAppStore(s => s.navigate),
    complete = useAppStore(s => s.completeRegistration);
  const [visible, setVisible] = useState<Record<string, boolean>>({}),
    [termsOpen, setTermsOpen] = useState(seller);

  const [submitError, setSubmitError] = useState('');
  const [photo, setPhoto] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  async function choosePhoto() {
    setPhotoError('');
    setPhotoBusy(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8, base64: Platform.OS === 'web' });
      if (!result.canceled) {
        const asset = result.assets[0];
        const uri = Platform.OS === 'web' && asset.base64 ? `data:${asset.mimeType || 'image/jpeg'};base64,${asset.base64}` : asset.uri;
        setPhoto(await preserveProductImage(uri));
      }
    } catch {
      setPhotoError('Could not save your photo. Please try again.');
    } finally { setPhotoBusy(false); }
  }
  const {
    control,
    handleSubmit,
    getValues,
    setValue,
    watch,
    formState: {
      isSubmitting
    }
  } = useForm<Values>({
    defaultValues: {
      name: '',
      business: '',
      email: '',
      phone: '+232 ',
      password: '',
      confirm: '',
      terms: false
    }
  });
  const acceptedTerms = watch('terms');
  const fields: {
    key: Exclude<keyof Values, 'terms'>;
    label: string;
    placeholder: string;
    icon: keyof typeof Ionicons.glyphMap;
  }[] = [{
    key: 'name',
    label: 'Full name',
    placeholder: 'Enter your full name',
    icon: 'person-outline'
  }, ...(seller ? [{
    key: 'business' as const,
    label: 'Business / shop name',
    placeholder: 'Enter your shop name',
    icon: 'storefront-outline' as const
  }] : []), {
    key: 'email',
    label: 'Email address',
    placeholder: 'Enter your email address',
    icon: 'mail-outline'
  }, {
    key: 'phone',
    label: 'Phone number',
    placeholder: '+232 76 123 456',
    icon: 'call-outline'
  }, {
    key: 'password', label: 'Password', placeholder: 'At least 8 characters', icon: 'lock-closed-outline'
  }, {
    key: 'confirm', label: 'Confirm password', placeholder: 'Re-enter your password', icon: 'lock-closed-outline'
  }];
  return <SafeAreaView style={s.root}><KeyboardAvoidingView style={{
      flex: 1
    }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled"><Pressable accessibilityLabel="Go back" accessibilityRole="button" style={s.back} onPress={() => navigate(seller ? 'auth' : 'auth')}><Ionicons name="chevron-back" size={26} color={colors.navy} /></Pressable><Text style={s.brand}>ONLINE AUCTION</Text><View style={s.heroIcon}><Ionicons name={seller ? 'storefront-outline' : 'bag-handle-outline'} size={30} color={colors.pink} /></View><Text accessibilityRole="header" style={s.heading}>{seller ? 'Create seller account' : 'Create buyer account'}</Text><Text style={s.subtitle}>{seller ? 'Build your shop and reach more buyers.' : 'Discover great finds. Bid, buy and make them yours.'}</Text><View style={s.roleChoices}><Pressable accessibilityRole="button" accessibilityState={{ selected: !seller }} onPress={() => !seller || navigate('buyer')} style={[s.roleChoice, !seller && s.roleChoiceSelected]}><Text style={[s.roleText, !seller && s.roleTextSelected]}>Buyer</Text></Pressable><Pressable accessibilityRole="button" accessibilityState={{ selected: seller }} onPress={() => seller ? setTermsOpen(true) : navigate('seller')} style={[s.roleChoice, seller && s.roleChoiceSelected]}><Text style={[s.roleText, seller && s.roleTextSelected]}>Seller/Vendor</Text></Pressable></View>

 <View style={s.formCard}><Text style={s.sectionHeading}>Your details</Text><Text style={s.sectionHint}>{seller ? 'Tell us about you and your business.' : 'A few details to get you started.'}</Text><View style={s.fields}>{fields.map(field => <Controller<Values, Exclude<keyof Values, 'terms'>> key={field.key} control={control} name={field.key} rules={{
            required: `${field.label} is required`,
            ...(field.key === 'email' ? {
              pattern: {
                value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                message: 'Enter a valid email address'
              }
            } : {}),
            ...(field.key === 'phone' ? {
              validate: (value: string) => seller ? /^\+232\s?\d{8}$/.test(value) || 'Seller registration requires +232 followed by 8 digits.' : /^\+[1-9]\d{0,2}\s\d{4,14}$/.test(value) && value.replace(/\D/g, '').length <= 15 || 'Enter a valid phone number for the selected country.'
            } : {}),
            ...(field.key === 'password' ? {
              minLength: {
                value: 8,
                message: 'Use at least 8 characters'
              }
            } : {}),
            ...(field.key === 'confirm' ? {
              validate: value => value === getValues('password') || 'Passwords do not match'
            } : {})
          }} render={({
            field: {
              onChange,
              onBlur,
              value
            },
            fieldState: {
              error
            }
          }) => field.key === 'phone' ? <RegistrationPhoneField value={String(value)} onChange={onChange} onBlur={onBlur} error={error?.message} seller={seller} /> : <View><Text style={s.label}>{field.label}</Text><View style={[s.inputWrap, error && s.invalid]}><Ionicons name={field.icon} size={20} color={colors.pink} /><TextInput accessibilityLabel={field.label} style={s.input} placeholder={field.placeholder} placeholderTextColor={colors.muted} value={String(value)} onChangeText={onChange} onBlur={onBlur} autoCapitalize={field.key === 'name' || field.key === 'business' ? 'words' : 'none'} autoCorrect={false} keyboardType={field.key === 'email' ? 'email-address' : 'default'} secureTextEntry={(field.key === 'password' || field.key === 'confirm') && !visible[field.key]} />{(field.key === 'password' || field.key === 'confirm') && <Pressable accessibilityRole="button" accessibilityLabel={visible[field.key] ? 'Hide password' : 'Show password'} hitSlop={10} onPress={() => setVisible(v => ({
                ...v,
                [field.key]: !v[field.key]
              }))}><Ionicons name={visible[field.key] ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.muted} /></Pressable>}</View>{error && <Text style={s.error}>{error.message}</Text>}</View>} />)}</View>
 <View style={s.photoSection}><View style={s.photoHeading}><Text style={s.label}>Profile photo</Text><Text style={s.photoOptional}>Optional</Text></View><View style={s.photoRow}><Pressable accessibilityRole="button" accessibilityLabel={photo ? 'Change profile photo' : 'Upload profile photo'} disabled={photoBusy} onPress={choosePhoto} style={s.photoButton}>{photo ? <Image source={{ uri: photo }} style={s.photo} /> : <Ionicons name="camera-outline" size={28} color={colors.pink} />}</Pressable><View style={s.photoActions}><Pressable accessibilityRole="button" disabled={photoBusy} onPress={choosePhoto} style={s.photoUploadButton}><Ionicons name="cloud-upload-outline" size={18} color={colors.pink} /><Text style={s.photoLink}>{photoBusy ? 'Saving photo...' : photo ? 'Change photo' : 'Upload photo'}</Text></Pressable>{photo !== '' && <Pressable accessibilityRole="button" accessibilityLabel="Remove profile photo" disabled={photoBusy} onPress={() => setPhoto('')} style={s.photoRemove}><Text style={s.photoOptional}>Remove photo</Text></Pressable>}</View></View>{photoError !== '' && <Text accessibilityRole="alert" style={s.error}>{photoError}</Text>}</View>
 {submitError !== '' && <Text accessibilityRole="alert" style={s.error}>{submitError}</Text>}
 {seller && <Pressable accessibilityRole="button" onPress={() => setTermsOpen(true)} style={s.termsReview}><Ionicons name={acceptedTerms ? 'checkmark-circle' : 'document-text-outline'} size={20} color={colors.pink} /><Text style={s.termsReviewText}>{acceptedTerms ? 'Seller terms accepted ? Review terms' : 'Review and accept seller terms'}</Text></Pressable>}<View style={seller ? s.createButtonGapSeller : s.createButtonGap} /><GradientButton square title={seller ? "Create seller account" : "Create buyer account"} disabled={seller && !acceptedTerms} loading={isSubmitting} onPress={handleSubmit(async values => {
          setSubmitError('');
          if (seller && !values.terms) {
            setSubmitError('You must agree to the seller terms and conditions and privacy policy before creating an account.');
            return;
          }
          try {
          if (!apiUrl) throw new Error('Account service is not configured. Please contact support.');
                    const account = await cloudAuth(true, {name:values.name,email:values.email,password:values.password,role:seller?'seller':'customer',businessName:values.business,phone:values.phone},photo);
          if (seller) {
            useSellerStore.getState().activateSellerAccount({
              profilePhoto: account?.profilePhoto || photo,
              fullName: account?.name || values.name,
              email: account?.email || values.email,
              businessName: account?.businessName || values.business
            });
            await cloudRequest('/seller/application', {business_name: account.businessName || values.business, phone: values.phone.trim()});
            useAppStore.getState().setSellerStatus('pending');
            complete(account?.name || values.name, account?.email || values.email, account?.profilePhoto || photo, 'pending');
          } else {
            complete(account?.name || values.name, account?.email || values.email, account?.profilePhoto || photo);
          }
          } catch (error) { setSubmitError(error instanceof Error ? error.message : 'Could not create account.'); }
        })} /></View><Text style={s.footer}>Already have an account? <Text style={s.link} onPress={() => navigate('login')}>Sign in</Text></Text></ScrollView></KeyboardAvoidingView><Modal visible={termsOpen} transparent animationType="fade" onRequestClose={() => setTermsOpen(false)}><View style={s.overlay}><View style={s.modal}><ScrollView contentContainerStyle={s.policyContent}><Text style={s.policyHeading}>Seller/Vendor Terms & Conditions</Text>{sellerConditions.map((condition, index) => <Text key={condition} style={s.policyText}>{index + 1}. {condition}</Text>)}<Text style={s.policyHeading}>Privacy Policy</Text><Text style={s.policyText}>{sellerPrivacyNotice}</Text></ScrollView><GradientButton title="Agree and Continue" onPress={() => { setValue('terms', true, { shouldValidate: true, shouldDirty: true }); setSubmitError(''); setTermsOpen(false); }} /><Pressable accessibilityRole="button" onPress={() => { setValue('terms', false, { shouldValidate: true, shouldDirty: true }); setTermsOpen(false); }} style={{ padding: 12 }}><Text style={[s.link, { textAlign: 'center' }]}>Not now</Text></Pressable></View></View></Modal></SafeAreaView>;
}
const s = StyleSheet.create({
  brand: { textAlign: 'center', fontSize: 12, letterSpacing: 2, fontWeight: '700', color: '#254B38', marginTop: 10, marginBottom: 26 },
  heroIcon: { width: 68, height: 68, borderRadius: 22, backgroundColor: '#E3F0E8', alignSelf: 'center', justifyContent: 'center', alignItems: 'center' },
  formCard: { padding: 20, borderRadius: 22, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2EAE5' },
  sectionHeading: { fontSize: 19, fontWeight: '700', color: colors.navy },
  sectionHint: { fontSize: 13, lineHeight: 20, color: '#66766D', marginTop: 5, marginBottom: 22 },
  termsReview: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, marginTop: 14 },
  termsReviewText: { flex: 1, color: colors.pink, fontSize: 13, lineHeight: 20, fontWeight: '600' },
  policyContent: { gap: 12 },
  policyHeading: { fontSize: 16, fontWeight: '700', color: colors.navy },
  policyText: { fontSize: 14, lineHeight: 21, color: colors.navy },
  photoSection: { marginTop: 20, padding: 16, borderWidth: 1, borderColor: colors.border, borderRadius: 16, backgroundColor: '#ffffff' },
  photoHeading: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 7 },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  photoButton: { width: 72, height: 72, borderRadius: 36, borderWidth: 1, borderColor: colors.border, backgroundColor: '#f6faf8', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  photo: { width: 72, height: 72, resizeMode: 'cover' },
  photoActions: { flex: 1, alignItems: 'flex-start', gap: 5 },
  photoUploadButton: { minHeight: 44, paddingHorizontal: 12, borderWidth: 1, borderColor: '#c8ded1', borderRadius: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
  photoLink: { color: colors.pink, fontWeight: '700', fontSize: 13 },
  photoOptional: { color: colors.muted, fontSize: 12 },
  photoRemove: { minHeight: 32, justifyContent: 'center', paddingHorizontal: 4 },
  root: {
    flex: 1,
    backgroundColor: '#F4F8F6'
  },
  content: {
    padding: 20,
    paddingTop: 24,
    paddingBottom: 36,
    flexGrow: 1,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center'
  },
  back: {
    position: 'absolute',
    top: 18,
    left: 12,
    zIndex: 1,
    padding: 9,
    borderRadius: 24,
    backgroundColor: '#FFFFFF'
  },
  heading: {
    fontSize: 28,
    fontWeight: '700',
    color: colors.navy,
    textAlign: 'center',
    marginTop: 16
  },
  subtitle: {
    fontSize: 14,
    color: '#66766D',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 19
  },
  roleChoices: {
    flexDirection: 'row',
    alignSelf: 'stretch',
    padding: 5,
    borderRadius: 14,
    backgroundColor: '#E5EDE8',
    gap: 6,
    marginTop: 24,
    marginBottom: 20
  },
  roleChoice: {
    flex: 1,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#ffffff',
    alignItems: 'center'
  },
  roleChoiceSelected: {
    backgroundColor: '#16824e',
    borderColor: '#16824e'
  },
  roleText: {
    fontSize: 14,
    color: colors.navy,
    fontWeight: '600'
  },
  roleTextSelected: {
    color: '#ffffff'
  },
  fields: {
    gap: 16,
    width: '100%'
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    minHeight: 54,
    backgroundColor: '#FAFCFB'
  },
  label: {
    fontSize: 14,
    color: colors.navy,
    fontWeight: '600',
    marginBottom: 8
  },
  input: {
    flex: 1,
    minWidth: 0,
    fontSize: 16,
    color: colors.navy,
    paddingVertical: 14,
    minHeight: 52
  },
  invalid: {
    borderColor: '#c72b56'
  },
  error: {
    color: '#c72b56',
    fontSize: 14,
    marginTop: 5
  },
  createButtonGap: { height: 18 },
  createButtonGapSeller: { height: 18 },
  footer: {
    fontSize: 14,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 18
  },
  link: {
    color: colors.pink,
    fontWeight: '700'
  },
  overlay: {
    flex: 1,
    backgroundColor: '#126B463d',
    justifyContent: 'center',
    padding: 24
  },
  modal: {
    maxHeight: '85%',
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    backgroundColor: 'white',
    borderRadius: 20,
    padding: 24,
    gap: 20
  }
});
