import { Redirect } from 'expo-router';

import { useAuth } from '@/context/auth-context';

export default function Index() {
  // The root layout only renders screens once the session is known.
  return <Redirect href={useAuth().isAuthenticated ? '/(tabs)' : '/login'} />;
}
