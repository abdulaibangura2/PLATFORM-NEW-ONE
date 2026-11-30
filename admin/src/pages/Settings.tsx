import {PlatformSettings} from '../components/PlatformControls';
import {useQuery} from '@tanstack/react-query';
import {useEffect} from 'react';
import { api, useAdminSession } from '../api';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Check, Save } from 'lucide-react';
import { useAdminStore } from '../store/useAdminStore';
export function Settings() {
  const {
    preferences,
    savePreferences
  } = useAdminStore();
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const {
    register,
    handleSubmit,
    formState: {
      errors,
      isDirty
    },
    reset
  } = useForm({
    defaultValues: preferences
  });
  const prefs=useQuery({queryKey:['admin-preferences'],queryFn:()=>api('/me/preferences')});
  useEffect(()=>{if(prefs.data)reset({...preferences,timeZone:prefs.data.time_zone});},[prefs.data,reset]);
  return <><header className="orders-topbar"><div className="orders-topbar-title"><span>Settings</span></div></header><PlatformSettings/><header className="page-heading"><div><p className="eyebrow">WORKSPACE PREFERENCES</p><h1>Settings</h1><p>Manage your profile and stored display preferences.</p></div></header><form className="panel settings-panel" onSubmit={handleSubmit(async values => {
      setError('');
      try {
        const user = await api('/me', {method:'PATCH',body:JSON.stringify({name:values.name.trim()})});
        await api('/me/preferences',{method:'POST',body:JSON.stringify({time_zone:values.timeZone,show_read_notifications:true,payment_preference:'mobile'})});
        useAdminSession.setState({user});
      savePreferences({
        ...values,
        name: values.name.trim(),
        email: values.email.trim()
      });
      reset(values);
      setSaved(true);
      } catch (exc) { setError(exc instanceof Error ? exc.message : 'Could not save profile.'); }
    })} onChange={() => setSaved(false)}><h2>Admin Profile</h2><p className="form-description">Your profile appears in the sidebar.</p><div className="form-grid"><label>Full name<input {...register('name', {
            required: 'Enter your name',
            validate: value => value.trim().length > 0 || 'Enter your name'
          })} aria-invalid={!!errors.name} />{errors.name && <span className="field-error">{errors.name.message}</span>}</label><label>Email address<input readOnly type="email" {...register('email', {
            required: 'Enter your email',
            pattern: {
              value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
              message: 'Enter a valid email'
            }
          })} aria-invalid={!!errors.email} />{errors.email && <span className="field-error">{errors.email.message}</span>}</label><label>Display time zone<select {...register('timeZone')}><option value="Atlantic/Reykjavik">Reykjavík · UTC</option><option value="Africa/Freetown">Freetown · UTC</option><option value="Europe/London">London</option></select></label><label>Currency<input value="Sierra Leonean leone (Le)" readOnly /></label></div>{error && <p role="alert" className="field-error">{error}</p>}<div className="settings-actions"><button className="primary-button" disabled={!isDirty} type="submit"><Save size={16} />Save Changes</button>{saved && <span className="saved-message" role="status"><Check size={16} />Profile saved</span>}</div></form></>;
}
