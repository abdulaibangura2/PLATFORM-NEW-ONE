import { useQueryClient } from '@tanstack/react-query';
import { syncSellerInventory } from '../../api/loginAccount';
import { useProductEditor, editStoredProduct } from '../../api/sellerProducts';
import { cloudRequest, uploadImage } from '../../api/cloud';
import React, { useState, useEffect } from 'react';
import { View, Text, Pressable, Image, ScrollView, StyleSheet, Platform, KeyboardAvoidingView, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Controller, useForm } from 'react-hook-form';
import * as ImagePicker from 'expo-image-picker';
import { Header, ui } from '../../components/Commerce';
import { SellerInput, SellerSheet, ss } from '../../components/SellerUI';
import { GradientButton } from '../../components/GradientButton';
import { ProductDraft, useSellerStore } from '../../store/useSellerStore';
import { useAppStore } from '../../store/useAppStore';
import { productDiscountPercent } from '../../api/products';
import { useCatalogStore } from '../../store/useCatalogStore';
export function AddProductScreen() {
  const editing = useProductEditor(s=>s.product);
  const queryClient = useQueryClient();
  const {
    productDraft,
    setProductDraft
  } = useSellerStore();
  const navigate = useAppStore(s => s.navigate);
  const [error, setError] = useState(''),
    [categoryOpen, setCategoryOpen] = useState(false),
    [stockOpen, setStockOpen] = useState(false),
    [conditionOpen, setConditionOpen] = useState(false),
    [imageMenu, setImageMenu] = useState(false);
  const {
    control,
    handleSubmit,
    setValue,
    getValues,
    watch,
    formState: { isSubmitting }
  } = useForm<ProductDraft>({
    defaultValues: editing ? {name:editing.name,category:editing.category,condition:editing.condition,description:editing.description,location:editing.location,price:String(editing.originalPrice ?? editing.price),stock:String(editing.stock),deliveryFee:String(editing.deliveryFee),images:editing.images} : productDraft
  });
  useEffect(() => {
    const subscription = watch(() => setProductDraft(getValues()));
    return () => subscription.unsubscribe();
  }, [watch, setProductDraft, getValues]);
  const images = watch('images'),
    category = watch('category'),
    stock = watch('stock'),
    condition = watch('condition'),
    price = watch('price');
  const discountPercent = productDiscountPercent();
  const enteredPrice = Number(price);
  const discountedPrice = Number.isFinite(enteredPrice) && enteredPrice > 0
    ? Math.round(Math.round(enteredPrice * 100) * (100 - discountPercent) / 100) / 100
    : 0;
  function saveDraft() {
    setProductDraft(getValues());
  }
  async function chooseImages() {
    setImageMenu(false);
    setError('');
    try {
      // The system photo picker grants access only to the selected images.
      const remaining = 5 - getValues('images').length;
      if (remaining <= 0) {
        setError('You can add up to five photos. Remove a photo to choose another.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: remaining,
        base64: Platform.OS === 'web',
        quality: 0.85
      });
      if (!result.canceled) setValue('images', [...getValues('images'), ...result.assets.map(asset => Platform.OS === 'web' && asset.base64 ? `data:${asset.mimeType || 'image/jpeg'};base64,${asset.base64}` : asset.uri)].slice(0, 5), {
        shouldValidate: true
      });
    } catch {
      setError('Could not open your photo library. Please try again.');
    }
  }
  return <SafeAreaView style={ui.root}><Header title={editing ? "Edit Product" : "Add Product"} onBack={() => {
      saveDraft();
      navigate('sellerDashboard');
    }} /><KeyboardAvoidingView style={{
      flex: 1
    }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><ScrollView contentContainerStyle={[ss.content, s.formContent]} keyboardShouldPersistTaps="handled">
 <View style={s.intro}><View style={s.introIcon}><Ionicons name="cube-outline" size={23} color="#16824e" /></View><View style={s.introCopy}><Text style={s.introTitle}>{editing ? 'Update your listing' : 'Create a new listing'}</Text><Text style={s.introText}>Add the details buyers need to discover and trust your product.</Text></View></View>
 <Controller control={control} name="name" rules={{
          required: 'Enter a product name',
          validate: v => v.trim().length > 0 || 'Enter a product name'
        }} render={({
          field,
          fieldState
        }) => <SellerInput labelStyle={s.regularText} inputStyle={s.input} label="Product Name" value={field.value} onChange={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} />} />
 <View style={s.field}><Text style={[ss.label, s.regularText]}>Product Categories</Text><Pressable accessibilityRole="button" accessibilityLabel={`Product Categories: ${category || 'not selected'}`} accessibilityState={{ expanded: categoryOpen }} onPress={() => setCategoryOpen(true)} style={s.category}><Text style={s.selectedValue}>{category}</Text><Ionicons name="chevron-down" color="#16824e" size={18} /></Pressable></View>
 <Controller control={control} name="price" rules={{
   required: 'Enter a price',
   validate: v => /^\d+(\.\d{1,2})?$/.test(v) && Number(v) > 0 || 'Enter a positive price with up to two decimals'
 }} render={({ field, fieldState }) => <SellerInput labelStyle={s.regularText} inputStyle={s.input} numeric label="Price (Nle)" value={field.value} onChange={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} />} />
 <Controller control={control} name="deliveryFee" rules={{
   required: 'Enter a delivery fee (0 for free delivery)',
   validate: v => /^\d+(\.\d{1,2})?$/.test(v) && Number(v) >= 0 || 'Enter a delivery fee of 0 or more'
 }} render={({ field, fieldState }) => <SellerInput labelStyle={s.regularText} inputStyle={s.input} numeric label="Delivery Fee (Nle)" value={field.value} onChange={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} />} />
 <View style={s.field}><Text style={[ss.label, s.regularText]}>Stock Quantity</Text><Pressable accessibilityRole="button" accessibilityLabel={`Stock Quantity: ${stock || 'not selected'}`} accessibilityState={{ expanded: stockOpen }} onPress={() => setStockOpen(true)} style={s.category}><Text style={s.selectedValue}>{stock}</Text><Ionicons name="chevron-down" color="#16824e" size={18} /></Pressable></View>
 <View style={s.field}><Text style={[ss.label, s.regularText]}>Product Condition</Text><Pressable accessibilityRole="button" accessibilityLabel={`Product Condition: ${condition || 'not selected'}`} accessibilityState={{ expanded: conditionOpen }} onPress={() => setConditionOpen(true)} style={s.category}><Text style={s.selectedValue}>{condition}</Text><Ionicons name="chevron-down" color="#16824e" size={18} /></Pressable></View>
 <Controller control={control} name="location" rules={{required:"Enter the product address"}} render={({field,fieldState})=><SellerInput labelStyle={s.regularText} inputStyle={s.input} label="Address" value={field.value || ""} onChange={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} />} />
 <Controller control={control} name="description" rules={{required:"Enter a description"}} render={({ field, fieldState }) => <View style={ss.inputWrap}><Text style={[ss.label, s.regularText]}>Description</Text><TextInput accessibilityLabel="Description" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} multiline textAlignVertical="top" style={[s.input, s.description]} />{fieldState.error && <Text style={ss.error}>{fieldState.error.message}</Text>}</View>} />
 <Pressable accessibilityRole="button" accessibilityLabel="Upload product images" onPress={() => setImageMenu(true)} style={s.upload}><Ionicons name="share-outline" color="#25A86A" size={37} /><Text style={s.uploadLabel}>Tap to upload product images</Text></Pressable>{images.length > 0 && <View style={s.images}>{images.map((uri, i) => <View key={`${uri}-${i}`} style={s.thumbnail}><Image source={{
              uri
            }} style={s.image} /><Pressable accessibilityRole="button" accessibilityLabel={`Remove image ${i + 1}`} onPress={() => setValue('images', images.filter((_, index) => index !== i))} style={s.remove}><Ionicons name="close-circle" size={21} color="#25A86A" /></Pressable></View>)}</View>}
 {error && <Text accessibilityRole="alert" style={ss.error}>{error}</Text>}
 </ScrollView></KeyboardAvoidingView><View style={ui.footer}><GradientButton square title={editing ? "Save Changes" : "Publish Product"} loading={isSubmitting} onPress={handleSubmit(async values => {
        setError('');
        if(!values.images.length){setError('Add at least one product image.');return;}
        try {
          const imageKeys = await Promise.all(values.images.map(async uri => {
            const index = editing?.images.indexOf(uri) ?? -1;
            return index >= 0 ? editing.imageKeys[index] : (await uploadImage(uri)).key;
          }));
          const payload = {name:values.name,category:values.category,description:values.description,condition:values.condition,location:values.location,price:values.price,stock:Number(values.stock),deliveryFee:values.deliveryFee,images:imageKeys,listing_type:'sale'};
          if(editing) await editStoredProduct(editing,payload);
          else await cloudRequest('/products',payload);
          useProductEditor.setState({product:null,notice:editing ? 'Product changes saved.' : 'Product published successfully.'});
          setProductDraft({name:'',category:'',price:'',stock:'',deliveryFee:'0',condition:'',description:'',location:'',images:[]});
          useCatalogStore.getState().clearCatalog();
          await queryClient.removeQueries({queryKey:['products']});
          await queryClient.invalidateQueries({queryKey:['products'], refetchType:'all'});
          void queryClient.invalidateQueries({queryKey:['seller-products']});
          void syncSellerInventory(true);
          navigate('sellerProducts');
        } catch (error) {
          setError(error instanceof Error ? error.message : 'Could not save the product. Please try again.');
        }
      })} /></View>
 <SellerSheet title="" visible={categoryOpen} onClose={() => setCategoryOpen(false)}>{['Electronics', 'Fashion', 'Jewelry', 'Watches', 'Furniture'].map(value => <Pressable key={value} accessibilityRole="radio" accessibilityState={{
        checked: category === value
      }} onPress={() => {
        setValue('category', value);
        setCategoryOpen(false);
      }} style={s.option}><Text style={[ss.value, s.regularText]}>{value}</Text><Ionicons name={category === value ? 'radio-button-on' : 'radio-button-off'} size={22} color="#25A86A" /></Pressable>)}</SellerSheet>
 <SellerSheet title="Stock Quantity" visible={stockOpen} onClose={() => setStockOpen(false)}>{Array.from(new Set([...Array.from({ length: 100 }, (_, i) => String(i + 1)), stock])).filter(Boolean).map(value => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: stock === value }} onPress={() => { setValue('stock', value); setStockOpen(false); }} style={s.option}><Text style={[ss.value, s.regularText]}>{value}</Text><Ionicons name={stock === value ? 'radio-button-on' : 'radio-button-off'} size={22} color="#25A86A" /></Pressable>)}<Controller control={control} name="stock" render={({ field }) => <SellerInput labelStyle={s.regularText} inputStyle={s.input} numeric label="Other quantity" value={field.value} onChange={field.onChange} onBlur={field.onBlur} />} /><GradientButton square title="Done" onPress={() => setStockOpen(false)} /></SellerSheet>
 <SellerSheet title="Product Condition" visible={conditionOpen} onClose={() => setConditionOpen(false)}>{['New', 'Used', 'Refurbished'].map(value => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: condition === value }} onPress={() => { setValue('condition', value); setConditionOpen(false); }} style={s.option}><Text style={[ss.value, s.regularText]}>{value}</Text><Ionicons name={condition === value ? 'radio-button-on' : 'radio-button-off'} size={22} color="#25A86A" /></Pressable>)}</SellerSheet>
 <SellerSheet title="Product Images" visible={imageMenu} onClose={() => setImageMenu(false)}><GradientButton square title="Choose from Photo Library" onPress={chooseImages} /><Text style={s.note}>Choose up to five product photos.</Text></SellerSheet>
 </SafeAreaView>;
}
const s = StyleSheet.create({
  formContent: { paddingTop: 14, backgroundColor: '#f7faf8' },
  intro: { flexDirection: 'row', alignItems: 'center', gap: 13, backgroundColor: '#eef8f2', borderRadius: 16, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: '#dcefe3' },
  introIcon: { width: 44, height: 44, borderRadius: 13, backgroundColor: '#d8f0df', alignItems: 'center', justifyContent: 'center' },
  introCopy: { flex: 1 }, introTitle: { color: '#173b2a', fontSize: 17, fontWeight: '800', marginBottom: 3 }, introText: { color: '#587064', fontSize: 12, lineHeight: 18 },
  regularText: { fontWeight: '400' },
  field: { marginBottom: 18 },
  discountPreview: { marginTop: -6, marginBottom: 18, padding: 14, borderRadius: 12, backgroundColor: '#eef8f2', borderWidth: 1, borderColor: '#d5eadc' },
  discountTitle: { color: '#16824e', fontSize: 14, fontWeight: '400', marginBottom: 5 },
  discountText: { color: '#53635a', fontSize: 12, lineHeight: 18 },
  selectedValue: { flex: 1, color: '#171827', fontSize: 15 },
  input: {
    marginTop: 8,
    minHeight: 54,
    borderWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#dfe6e2',
    borderBottomColor: '#dfe6e2',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#ffffff',
    color: '#171827',
    fontSize: 16
  },
  description: { minHeight: 120 },
  upload: {
    backgroundColor: '#f8fcf9',
    minHeight: 132,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    marginTop: 5,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#b9d9c5',
    borderStyle: 'dashed'
  },
  uploadLabel: {
    fontSize: 14,
    color: '#173b2a',
    fontWeight: '700'
  },
  uploadIcon: { width: 48, height: 48, borderRadius: 14, backgroundColor: '#e5f5e9', alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
  uploadHint: { color: '#839188', fontSize: 11 },
  category: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 54,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#dfe6e2',
    borderRadius: 12,
    backgroundColor: '#ffffff',
    marginTop: 8
  },
  images: {
    flexDirection: 'row',
    gap: 9,
    marginBottom: 20,
    flexWrap: 'wrap'
  },
  thumbnail: {
    width: 57,
    height: 63
  },
  image: {
    width: '100%',
    height: '100%',
    borderRadius: 7
  },
  remove: {
    position: 'absolute',
    right: -5,
    top: -6
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 15,
    borderBottomWidth: 1,
    borderBottomColor: '#edf0f8'
  },
  demo: {
    paddingVertical: 23,
    alignItems: 'center'
  },
  note: {
    fontSize: 12,
    lineHeight: 20,
    color: '#111111'
  }
});
