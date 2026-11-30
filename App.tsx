import { SellerPendingScreen } from './src/screens/seller/SellerPendingScreen';
import { EmailOtpModal } from './src/components/EmailOtpModal';
import React, { useEffect, useState } from 'react';
import { SplashScreen } from './src/screens/SplashScreen';
import { GetStartedScreen } from './src/screens/GetStartedScreen';
import {AppState} from 'react-native';
import {loadAccountState} from './src/api/platform';
import {apiUrl} from './src/api/cloud';
import { View, Text, Pressable, StyleSheet, BackHandler, Platform, StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient as client } from './src/api/queryClient';
import { guardSellerScreen, useAppStore } from './src/store/useAppStore';
import { AuthWelcomeScreen } from './src/screens/AuthWelcomeScreen';
import { RegistrationScreen } from './src/screens/RegistrationScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { SearchScreen } from './src/screens/SearchScreen';
import { ProductDetailsScreen } from './src/screens/ProductDetailsScreen';
import { CartScreen } from './src/screens/CartScreen';
import { CheckoutScreen } from './src/screens/CheckoutScreen';
import { PaymentScreen } from './src/screens/PaymentScreen';
import { LiveAuctionScreen } from './src/screens/LiveAuctionScreen';
import { NotificationsScreen } from './src/screens/NotificationsScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { SellerDashboardScreen } from './src/screens/seller/SellerDashboardScreen';
import { AddProductScreen } from './src/screens/seller/AddProductScreen';
import { CreateAuctionScreen } from './src/screens/seller/CreateAuctionScreen';
import { MyProductsScreen } from './src/screens/seller/MyProductsScreen';
import { MyAuctionsScreen } from './src/screens/seller/MyAuctionsScreen';
import { SellerOrdersScreen } from './src/screens/seller/SellerOrdersScreen';
import { SellerNotificationsScreen } from './src/screens/seller/SellerNotificationsScreen';
import { SellerProfileScreen } from './src/screens/seller/SellerProfileScreen';
import { SellerRegistrationScreen } from './src/screens/seller/SellerRegistrationScreen';
export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setShowSplash(false), 2000);
    return () => clearTimeout(timer);
  }, []);
  const email=useAppStore(s=>s.email);
  const accountError=useAppStore(s=>s.accountError);
  useEffect(()=>{client.getMutationCache().clear();client.removeQueries({predicate:query=>query.queryKey[0]!=='products'});if(email&&apiUrl)void loadAccountState().catch(e=>{if(useAppStore.getState().email===email)useAppStore.setState({accountError:e.message});});},[email]);
  useEffect(()=>{
    const sub=AppState.addEventListener('change',state=>{if(state==='active'&&useAppStore.getState().email){void loadAccountState().catch(e=>{if(useAppStore.getState().email)useAppStore.setState({accountError:e.message});});}});
    return ()=>sub.remove();
  },[]);
  const requestedScreen = useAppStore(s => s.screen);
  const sellerStatus = useAppStore(s => s.sellerStatus);
  const screen = guardSellerScreen(requestedScreen, sellerStatus, email);
  const selectedProductId = useAppStore(s => s.selectedProductId);
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      const state = useAppStore.getState();
      const sellerScreen = (screen.startsWith('seller') && screen !== 'seller') || screen === 'addProduct' || screen === 'createAuction';
      if (screen === 'sellerPending' || (sellerScreen && state.sellerStatus !== 'approved')) {
        state.logout();
        return true;
      }
      if (screen === 'auth' || screen === 'login' || screen === 'home') return false;
      if (screen === 'sellerDashboard') {
        state.navigate('login');
        return true;
      }
      const previous = screen === 'sellerNotifications' ? 'sellerProfile' : screen === 'sellerProfile' ? 'sellerDashboard' : screen === 'addProduct' || screen === 'createAuction' || screen === 'sellerProducts' || screen === 'sellerAuctions' || screen === 'sellerOrders' ? 'sellerDashboard' : screen === 'buyer' || screen === 'seller' ? 'auth' : screen === 'details' ? state.productOrigin : screen === 'payment' ? 'checkout' : screen === 'checkout' ? state.checkoutProductId ? 'details' : 'cart' : screen === 'notifications' ? 'profile' : 'home';
      state.navigate(previous);
      return true;
    });
    return () => subscription.remove();
  }, [screen]);
  let content: React.ReactNode;
  switch (screen) {
    case 'sellerPending':
      content = <SellerPendingScreen />;
      break;
    case 'sellerNotifications':
      content = <SellerNotificationsScreen />;
      break;
    case 'sellerProfile':
      content = <SellerProfileScreen />;
      break;
    case 'sellerRegistration':
      content = <SellerRegistrationScreen />;
      break;
    case 'sellerProducts':
      content = <MyProductsScreen />;
      break;
    case 'sellerAuctions':
      content = <MyAuctionsScreen />;
      break;
    case 'sellerOrders':
      content = <SellerOrdersScreen />;
      break;
    case 'sellerDashboard':
      content = <SellerDashboardScreen />;
      break;
    case 'addProduct':
      content = <AddProductScreen />;
      break;
    case 'createAuction':
      content = <CreateAuctionScreen />;
      break;
    case 'auth':
      content = <GetStartedScreen />;
      break;
    case 'login':
      content = <AuthWelcomeScreen />;
      break;
    case 'home':
      content = <HomeScreen />;
      break;
    case 'search':
      content = <SearchScreen />;
      break;
    case 'details':
      content = <ProductDetailsScreen key={selectedProductId} />;
      break;
    case 'cart':
      content = <CartScreen />;
      break;
    case 'checkout':
      content = <CheckoutScreen />;
      break;
    case 'payment':
      content = <PaymentScreen />;
      break;
    case 'auction':
      content = <LiveAuctionScreen />;
      break;
    case 'notifications':
      content = <NotificationsScreen />;
      break;
    case 'profile':
      content = <ProfileScreen />;
      break;
    case 'seller':
      content = <RegistrationScreen key="seller-registration-form" seller />;
      break;
    case 'buyer':
      content = <RegistrationScreen />;
      break;
    default:
      content = <GetStartedScreen />;
  }
  if ((screen.startsWith('seller') && screen !== 'sellerPending' && screen !== 'seller') || screen === 'addProduct' || screen === 'createAuction') {
    if (sellerStatus !== 'approved') content = <SellerPendingScreen />;
  }
  return <QueryClientProvider client={client}><SafeAreaProvider><View style={s.canvas}><View style={s.phone}><StatusBar barStyle={showSplash || screen === 'auth' ? 'light-content' : 'dark-content'} hidden={false} />{showSplash ? <SplashScreen /> : <>{accountError&&<Pressable accessibilityRole='button' onPress={()=>useAppStore.setState({accountError:''})} style={{padding:12,backgroundColor:'#ffeded'}}><Text accessibilityRole='alert'>{accountError} (tap to dismiss)</Text></Pressable>}{content}</>}</View></View>{!showSplash && <EmailOtpModal />}</SafeAreaProvider></QueryClientProvider>;
}
const s = StyleSheet.create({
  canvas: {
    flex: 1,
    backgroundColor: '#ffffff',
    alignItems: 'center'
  },
  phone: {
    flex: 1,
    width: '100%',
    maxWidth: 440,
    backgroundColor: '#ffffff',
    overflow: 'hidden'
  }
});
